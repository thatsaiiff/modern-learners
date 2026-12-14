package com.modernlearners.student

import android.app.Application
import com.modernlearners.student.data.network.ModernLearnersRepository
import com.modernlearners.student.data.network.PersistentCookieJar

class ModernLearnersApp : Application() {
    lateinit var cookieJar: PersistentCookieJar
        private set

    lateinit var repository: ModernLearnersRepository
        private set

    override fun onCreate() {
        super.onCreate()
        cookieJar = PersistentCookieJar(this)
        repository = ModernLearnersRepository(
            baseUrl = BuildConfig.API_BASE_URL,
            cookieJar = cookieJar,
            prefs = getSharedPreferences("ml_student_prefs", MODE_PRIVATE)
        )
    }
}
