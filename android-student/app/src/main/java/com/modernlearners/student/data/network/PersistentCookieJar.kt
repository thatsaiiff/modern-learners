package com.modernlearners.student.data.network

import android.content.Context
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persists HttpOnly session cookies (`ml_student_session`) for the 24h TTL across app restarts.
 */
class PersistentCookieJar(context: Context) : CookieJar {
    private val prefs = context.getSharedPreferences("ml_student_cookies", Context.MODE_PRIVATE)
    private val lock = Any()

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        synchronized(lock) {
            val map = loadAll().toMutableMap()
            val now = System.currentTimeMillis()
            for (c in cookies) {
                val key = "${c.domain}|${c.path}|${c.name}"
                if (c.expiresAt <= now || c.value.isEmpty()) {
                    map.remove(key)
                } else {
                    map[key] = c
                }
            }
            persist(map.values.toList())
        }
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val all = loadAll().values.toList()
            val valid = all.filter { it.expiresAt > now }
            if (valid.size != all.size) {
                persist(valid)
            }
            return valid.filter { it.matches(url) }
        }
    }

    fun clear() {
        synchronized(lock) {
            prefs.edit().remove("cookies_json").apply()
        }
    }

    private fun loadAll(): Map<String, Cookie> {
        val raw = prefs.getString("cookies_json", null) ?: return emptyMap()
        val out = LinkedHashMap<String, Cookie>()
        return try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val builder = Cookie.Builder()
                    .name(o.getString("name"))
                    .value(o.getString("value"))
                    .expiresAt(o.getLong("expiresAt"))
                    .path(o.optString("path", "/"))
                val domain = o.getString("domain")
                if (o.optBoolean("hostOnly", false)) builder.hostOnlyDomain(domain) else builder.domain(domain)
                if (o.optBoolean("secure", true)) builder.secure()
                if (o.optBoolean("httpOnly", true)) builder.httpOnly()
                val cookie = builder.build()
                out["${cookie.domain}|${cookie.path}|${cookie.name}"] = cookie
            }
            out
        } catch (_: Exception) {
            emptyMap()
        }
    }

    private fun persist(cookies: List<Cookie>) {
        val arr = JSONArray()
        for (c in cookies) {
            arr.put(
                JSONObject().apply {
                    put("name", c.name)
                    put("value", c.value)
                    put("expiresAt", c.expiresAt)
                    put("domain", c.domain)
                    put("path", c.path)
                    put("secure", c.secure)
                    put("httpOnly", c.httpOnly)
                    put("hostOnly", c.hostOnly)
                }
            )
        }
        prefs.edit().putString("cookies_json", arr.toString()).apply()
    }
}
