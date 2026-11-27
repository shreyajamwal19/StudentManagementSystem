import app.main as m

def test_final_benchmark_summary_is_preferred_over_smoke():
    f, smoke = m._perf_file()
    assert f is not None and smoke is False
    assert f.name in ("performance_summary_final2.csv", "performance_summary.csv")
