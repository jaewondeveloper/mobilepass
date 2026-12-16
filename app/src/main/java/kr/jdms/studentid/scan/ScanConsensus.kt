package kr.jdms.studentid.scan

/** 한 장의 프레임에서 읽은 결과. */
data class Observation(
    val barcode: String? = null,   // 바코드 디코더가 읽은 값(형식 검증 완료)
    val ocrCode: String? = null,   // 인쇄된 코드를 OCR로 읽은 값 (보조)
    val name: String? = null,
    val hasSchool: Boolean = false,
    val hasTitle: Boolean = false,
    val hasPrincipal: Boolean = false,   // 뒷면 '중동중학교장'
    val hasAddress: Boolean = false,
    val hasTel: Boolean = false,
    val expiry: String? = null,          // 유효기간 끝 'yyyy-MM-dd'
    val birth: String? = null,           // 생년월일 'yyyy-MM-dd'
)

data class ScanResult(val code: String, val name: String, val expiry: String = "", val birth: String = "")

/**
 * 최근 프레임들의 결과를 모아 값을 확정한다. (안드로이드 의존성 없음)
 *
 * - 이름·유효기간·생년월일은 OCR 한 프레임 오독에 흔들리므로, 같은 값이 여러 프레임에 걸쳐
 *   반복돼야(= [MIN_NAME_SCORE]/[MIN_EXPIRY_SCORE]/[MIN_BIRTH_SCORE]) 확정한다 — 너무 빨리 확정되는 것을 막는다
 * - 서로 다른 값이 비슷하게 섞이면(1등이 2등의 2배 미만) 보류하고 계속 스캔 → 오인식 방지
 * - 바코드는 형식 검증(영문 1 + 숫자 7)을 통과한 값만 쓰고, 최근 [window]개 프레임만 반영
 * - 이름이 없으면 확정하지 않는다 (직접 입력 같은 임의 UI를 두지 않음)
 * - 앞면(이름)과 뒷면(유효기간·생년월일)을 천천히 오가도 증거가 사라지지 않도록 [window] 를 넉넉히 둔다
 */
class ScanConsensus(private val window: Int = 16) {
    private val entries = ArrayDeque<Observation>()

    /** 학교명이 한 번이라도 읽혔는지 (리셋 전까지 유지) */
    var schoolSeen = false
        private set

    /** 뒷면의 '중동중학교장', 주소, 전화번호가 읽혔는지 (리셋 전까지 유지) */
    var principalSeen = false; private set
    var addressSeen = false; private set
    var telSeen = false; private set
    val backSeen: Boolean get() = principalSeen && addressSeen && telSeen

    fun add(obs: Observation) {
        if (obs.hasPrincipal) principalSeen = true
        if (obs.hasAddress) addressSeen = true
        if (obs.hasTel) telSeen = true
        entries.addLast(obs)
        while (entries.size > window) entries.removeFirst()
        if (obs.hasSchool) schoolSeen = true
    }

    fun reset() {
        entries.clear()
        schoolSeen = false
        principalSeen = false; addressSeen = false; telSeen = false
    }

    private fun codeScores(): Map<String, Int> {
        val m = HashMap<String, Int>()
        for (e in entries) {
            e.barcode?.let { m.merge(it, 2, Int::plus) }
            e.ocrCode?.let { m.merge(it, 1, Int::plus) }
        }
        return m
    }

    private fun nameScores(): Map<String, Int> {
        val m = HashMap<String, Int>()
        for (e in entries) e.name?.let { m.merge(it, 1, Int::plus) }
        return m
    }

    private fun leader(scores: Map<String, Int>, minScore: Int): String? {
        val sorted = scores.entries.sortedByDescending { it.value }
        val top = sorted.firstOrNull() ?: return null
        if (top.value < minScore) return null
        val second = sorted.getOrNull(1)
        if (second != null && top.value < second.value * 2) return null
        return top.key
    }

    fun leadingCode(): String? = leader(codeScores(), MIN_CODE_SCORE)
    fun leadingName(): String? = leader(nameScores(), MIN_NAME_SCORE)

    fun leadingExpiry(): String? {
        val m = HashMap<String, Int>()
        for (e in entries) e.expiry?.let { m.merge(it, 1, Int::plus) }
        return leader(m, MIN_EXPIRY_SCORE)
    }

    fun leadingBirth(): String? {
        val m = HashMap<String, Int>()
        for (e in entries) e.birth?.let { m.merge(it, 1, Int::plus) }
        return leader(m, MIN_BIRTH_SCORE)
    }

    /** 합의된 최종 결과. 아직이면 null. */
    fun result(): ScanResult? {
        if (!schoolSeen) return null
        val code = leadingCode() ?: return null
        val name = leadingName() ?: return null
        if (!backSeen) return null           // 중동중학교 학생증 뒷면 양식(교장·주소·전화)이 모두 보여야 한다
        val expiry = leadingExpiry() ?: return null
        val birth = leadingBirth() ?: return null
        return ScanResult(code, name, expiry, birth)
    }

    companion object {
        const val MIN_CODE_SCORE = 2   // 바코드 1프레임 (OCR 코드만이면 2프레임) — 바코드 디코딩은 오독 거의 없어 그대로 둔다
        const val MIN_NAME_SCORE = 3   // 이름은 같은 글자가 3프레임은 반복돼야 확정 (한 프레임 오독 방지, 너무 빠른 확정 방지)
        const val MIN_EXPIRY_SCORE = 2
        const val MIN_BIRTH_SCORE = 2
    }
}
