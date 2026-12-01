import unittest

from repeats import GFF, REPEAT_TYPES, _overlaps, event_repeat, load_k12_repeats


class RepeatOverlapTest(unittest.TestCase):
    def test_zero_width_insertion_hits_closed_start(self) -> None:
        repeats = [{"start0": 10, "end0": 20, "name": "IS1", "type": "mobile_genetic_element"}]
        self.assertEqual(event_repeat(10, 10, repeats)["name"], "IS1")
        self.assertIsNone(event_repeat(20, 20, repeats))
        self.assertIsNone(event_repeat(8, 9, repeats))

    def test_span_overlap_is_half_open(self) -> None:
        self.assertTrue(_overlaps(5, 12, 10, 20))
        self.assertFalse(_overlaps(0, 10, 10, 20))
        self.assertTrue(_overlaps(10, 11, 10, 20))

    @unittest.skipUnless(GFF.is_file(), "K-12 GFF lives in local overnight_raw")
    def test_k12_gff_has_mobile_elements(self) -> None:
        repeats = load_k12_repeats()
        self.assertGreater(len(repeats), 10)
        types = {row["type"] for row in repeats}
        self.assertTrue(types <= REPEAT_TYPES)
        self.assertTrue("mobile_genetic_element" in types or "repeat_region" in types)


if __name__ == "__main__":
    unittest.main()
