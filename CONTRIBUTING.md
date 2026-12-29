# Contributing

本仓库是课程项目。改界面或流水线之前先跑测试。需要 Python 3.11 或更新版本，以及 Node.js 20 或更新版本。在仓库根目录执行：

```
python -m unittest discover -s pipeline -p "test_*.py"
npm test --prefix web
npm run lint --prefix web
```

不要把 `overnight_raw/` 推进 git。不要编造单倍型走法、AUROC 或独立线性集合。wave VCF 不能当线性侧。界面和 README 里的测量数字必须能对上 `results/`。
