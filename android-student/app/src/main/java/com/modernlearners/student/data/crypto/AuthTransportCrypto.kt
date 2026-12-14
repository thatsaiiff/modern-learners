package com.modernlearners.student.data.crypto

import android.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.security.KeyFactory
import java.security.PublicKey
import java.security.SecureRandom
import java.security.spec.MGF1ParameterSpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource

/**
 * Matches Node `lib/auth/transport-crypto.ts`:
 * encrypts JSON `{ ts, nonce, ...fields }` using RSA-OAEP with SHA-256 for BOTH
 * digest and MGF1 so Android JCA matches WebCrypto / Node `privateDecrypt({ oaepHash: "sha256" })`.
 */
object AuthTransportCrypto {
    const val ALGORITHM = "RSA-OAEP-256"
    private val secureRandom = SecureRandom()

    fun parseSpkiPem(pem: String): PublicKey {
        val stripped = pem
            .replace("-----BEGIN PUBLIC KEY-----", "")
            .replace("-----END PUBLIC KEY-----", "")
            .replace("\\s".toRegex(), "")
        val der = java.util.Base64.getDecoder().decode(stripped)
        val spec = X509EncodedKeySpec(der)
        return KeyFactory.getInstance("RSA").generatePublic(spec)
    }

    fun encryptCredentials(
        publicKeyPem: String,
        rollNumber: String,
        pin: String,
        timestampMs: Long = System.currentTimeMillis(),
        nonceHex: String = randomNonceHex()
    ): String {
        val payload: JsonObject = buildJsonObject {
            put("rollNumber", rollNumber.trim())
            put("pin", pin.trim())
            put("ts", timestampMs)
            put("nonce", nonceHex)
        }
        val plaintextBytes = Json.encodeToString(JsonObject.serializer(), payload).toByteArray(Charsets.UTF_8)
        val publicKey = parseSpkiPem(publicKeyPem)
        val cipher = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding")
        val oaepSpec = OAEPParameterSpec(
            "SHA-256",
            "MGF1",
            MGF1ParameterSpec.SHA256,
            PSource.PSpecified.DEFAULT
        )
        cipher.init(Cipher.ENCRYPT_MODE, publicKey, oaepSpec)
        val encrypted = cipher.doFinal(plaintextBytes)
        return java.util.Base64.getEncoder().encodeToString(encrypted)
    }

    private fun randomNonceHex(): String {
        val bytes = ByteArray(10)
        secureRandom.nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }
}
