plugins {
    id("com.android.application")
}

android {
    namespace = "kr.vtuber.booth"
    compileSdk = 34

    defaultConfig {
        applicationId = "kr.vtuber.booth"
        minSdk = 24          // 안드로이드 7.0 이상 (대부분의 전자칠판)
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // 스토어 배포용이 아니라 학교 기기에 직접 설치하는 앱이라 디버그 키로 서명(바로 설치 가능)
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }

    // 웹앱(../index.html 등)을 빌드할 때 assets/www 로 복사해서 APK 안에 넣는다
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webassets"))
}

val copyWeb = tasks.register<Copy>("copyWeb") {
    from(rootProject.projectDir.parentFile) {
        include("index.html", "style.css", "manifest.webmanifest")
        include("js/**", "icons/**", "vendor/**", "models/**")
    }
    into(layout.buildDirectory.dir("generated/webassets/www"))
}
tasks.matching { it.name == "preBuild" }.configureEach { dependsOn(copyWeb) }
