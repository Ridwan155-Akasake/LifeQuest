plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Build against another HQ, e.g. the emulator talking to a dev server on this PC:
//   gradlew assembleDebug -PhqUrl=http://10.0.2.2:3210
val hqUrl = (project.findProperty("hqUrl") as String?) ?: "https://hq.ridwansharif.com"

android {
    namespace = "com.ridwansharif.hq"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.ridwansharif.hq"
        minSdk = 26
        targetSdk = 34
        versionCode = 5
        versionName = "1.4.0"
        buildConfigField("String", "HQ_URL", "\"$hqUrl\"")
    }
    buildFeatures { buildConfig = true }
    buildTypes {
        release {
            isMinifyEnabled = false
            // Personal sideloaded app: signed with this PC's debug key so updates install over it.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
}
