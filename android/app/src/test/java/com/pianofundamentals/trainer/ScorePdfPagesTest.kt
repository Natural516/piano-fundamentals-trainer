package com.pianofundamentals.trainer

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class ScorePdfPagesTest {
    private fun crop(ink: (Int, Int) -> Boolean) = scorePaperBounds(600, 900) { y, row ->
        for (x in row.indices) row[x] = if (ink(x, y)) 0xff232323.toInt() else -1
    }

    @Test fun blankAndSparseKeepWholeSheet() {
        val whole = intArrayOf(0, 0, 600, 900)
        assertArrayEquals(whole, crop { _, _ -> false })
        assertArrayEquals(whole, crop { x, y -> x in 80..520 && y in 90..100 })
    }

    @Test fun preservesIsolatedFingeringsAndPageNumber() {
        val rect = crop { x, y ->
            (x in 88..495 && y in 150..760 && y % 9 == 0) ||
                (x == 34 && y == 72) || (x == 306 && y == 835)
        }
        assertArrayEquals(intArrayOf(21, 59, 509, 849), rect)
    }

    @Test fun keepsFaintAndColoredMarksAtEdges() {
        val rect = scorePaperBounds(600, 900) { y, row ->
            row.fill(-1)
            if (y in 98..790) row.fill(0xff202020.toInt(), 91, 521)
            if (y == 1) row[4] = 0xffebebeb.toInt()
            if (y == 891) row[598] = 0xffffee00.toInt()
        }
        assertArrayEquals(intArrayOf(0, 0, 600, 900), rect)
    }

    @Test fun neverRemovesMoreThanOneFifthPerEdge() {
        assertArrayEquals(intArrayOf(120, 180, 480, 720), crop { x, y -> x in 151..450 && y in 220..681 })
    }

    @Test fun originalCopyIsExactAndFileLimitsRemainSeparate() {
        assertEquals(12L * 1024 * 1024, SCORE_FILE_LIMIT)
        assertEquals(128L * 1024 * 1024, PDF_BYTE_LIMIT)
        val payload = ByteArray(70000) { it.toByte() }
        val out = ByteArrayOutputStream()
        copyScoreBounded(ByteArrayInputStream(payload), out, 70000)
        assertArrayEquals(payload, out.toByteArray())
        val failure = runCatching { copyScoreBounded(ByteArrayInputStream(payload), out, 69999) }.exceptionOrNull()
        assertEquals("tooLarge", (failure as ScoreLibraryError).code)
    }
}
