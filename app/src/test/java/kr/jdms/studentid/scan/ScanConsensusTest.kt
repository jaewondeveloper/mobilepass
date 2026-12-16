package kr.jdms.studentid.scan

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ScanConsensusTest {
    private fun obs(code: String? = null, name: String? = null, school: Boolean = false, ocr: String? = null, back: Boolean = true) =
        Observation(barcode = code, ocrCode = ocr, name = name, hasSchool = school, hasPrincipal = back, hasAddress = back, hasTel = back, expiry = if (back) "2028-02-28" else null, birth = if (back) "2012-02-27" else null)

    @Test fun oneFrameIsNotEnoughButRepeatedFramesAre() {
        val c = ScanConsensus()
        c.add(obs("S1234567", "홍길동", true))
        assertNull(c.result())                  // 한 프레임 오독에 흔들리지 않도록, 한 번 읽힌 걸로는 확정하지 않는다
        repeat(2) { c.add(obs("S1234567", "홍길동", true)) }
        assertEquals(ScanResult("S1234567", "홍길동", "2028-02-28", "2012-02-27"), c.result())
    }

    @Test fun resultsCombineAcrossFrames() {
        val c = ScanConsensus()
        c.add(obs("S1234567", null, true))      // 이름만 못 읽은 프레임
        assertNull(c.result())
        repeat(3) { c.add(obs(null, "홍길동", false)) }   // 이름만 읽힌 프레임이 반복돼야 확정
        assertEquals(ScanResult("S1234567", "홍길동", "2028-02-28", "2012-02-27"), c.result())
    }

    @Test fun nameIsRequired() {
        val c = ScanConsensus()
        repeat(5) { c.add(obs("S1234567", null, true)) }
        assertNull(c.result())
    }

    @Test fun schoolTextIsRequired() {
        val c = ScanConsensus()
        repeat(3) { c.add(obs("S1234567", "홍길동", false)) }
        assertNull(c.result())
        c.add(obs(null, null, true))
        assertEquals("S1234567", c.result()?.code)
    }

    @Test fun majorityWinsOverOneBadFrame() {
        val c = ScanConsensus()
        repeat(3) { c.add(obs("S1234567", "홍길동", true)) }
        c.add(obs("S1234567", "홍길똥", true))
        assertEquals(ScanResult("S1234567", "홍길동", "2028-02-28", "2012-02-27"), c.result())
    }

    @Test fun ambiguousIsNotAccepted() {
        val c = ScanConsensus()
        c.add(obs("S1111111", "김가나", true))
        c.add(obs("S2222222", "김다라", true))
        assertNull(c.result())                  // 값이 갈리면 보류하고 계속 스캔
    }

    @Test fun ocrCodeAloneNeedsTwoFrames() {
        val c = ScanConsensus()
        c.add(obs(null, "홍길동", true, ocr = "S1234567"))
        assertNull(c.leadingCode())             // OCR 코드는 1점
        c.add(obs(null, "홍길동", true, ocr = "S1234567"))
        assertEquals("S1234567", c.leadingCode())
    }

    @Test fun windowForgetsOldCard() {
        val c = ScanConsensus(window = 3)
        repeat(3) { c.add(obs("S1111111", "김가나", true)) }
        repeat(3) { c.add(obs("S2222222", "이다라", true)) }
        assertEquals(ScanResult("S2222222", "이다라", "2028-02-28", "2012-02-27"), c.result())
    }

    @Test fun backSideFieldsAreRequired() {
        val c = ScanConsensus()
        c.add(obs(code = "S1234567", name = "홍길동", school = true, back = false))
        assertNull(c.result())
    }

    @Test fun backSideFieldsNeedRepeatedReading() {
        val c = ScanConsensus()
        repeat(3) { c.add(obs("S1234567", "홍길동", true, back = false)) }
        c.add(Observation(hasPrincipal = true, hasAddress = true, hasTel = true, expiry = "2028-02-28", birth = "2012-02-27"))
        assertNull(c.result())                  // 유효기간·생년월일도 한 프레임으로는 확정하지 않는다
        c.add(Observation(hasPrincipal = true, hasAddress = true, hasTel = true, expiry = "2028-02-28", birth = "2012-02-27"))
        assertEquals(ScanResult("S1234567", "홍길동", "2028-02-28", "2012-02-27"), c.result())
    }

    @Test fun birthIsRequired() {
        val c = ScanConsensus()
        c.add(Observation(barcode = "S1234567", name = "홍길동", hasSchool = true, hasPrincipal = true, hasAddress = true, hasTel = true, expiry = "2028-02-28", birth = null))
        assertNull(c.result())
    }
}
