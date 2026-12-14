package com.modernlearners.student.data.crypto

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.spec.MGF1ParameterSpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource

class AuthTransportCryptoTest {

    @Test
    fun encryptCredentials_roundTripsWithSha256OaepAndMgf1() {
        val gen = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }
        val keyPair = gen.generateKeyPair()
        val spkiB64 = Base64.getEncoder().encodeToString(keyPair.public.encoded)
        val pem = "-----BEGIN PUBLIC KEY-----\n$spkiB64\n-----END PUBLIC KEY-----"

        val encryptedB64 = AuthTransportCrypto.encryptCredentials(
            publicKeyPem = pem,
            rollNumber = " 08-2627-001 ",
            pin = "7243",
            timestampMs = 1796050000000L,
            nonceHex = "deadbeefcafe1234"
        )

        val cipher = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding")
        cipher.init(
            Cipher.DECRYPT_MODE,
            keyPair.private,
            OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA256, PSource.PSpecified.DEFAULT)
        )
        val decodedJson = String(cipher.doFinal(Base64.getDecoder().decode(encryptedB64)), Charsets.UTF_8)
        val obj = Json.parseToJsonElement(decodedJson).jsonObject

        assertEquals("RSA-OAEP-256", AuthTransportCrypto.ALGORITHM)
        assertEquals("08-2627-001", obj["rollNumber"]?.jsonPrimitive?.content)
        assertEquals("7243", obj["pin"]?.jsonPrimitive?.content)
        assertEquals(1796050000000L, obj["ts"]?.jsonPrimitive?.long)
        assertEquals("deadbeefcafe1234", obj["nonce"]?.jsonPrimitive?.content)
        assertTrue(encryptedB64.length > 100)
    }
}
