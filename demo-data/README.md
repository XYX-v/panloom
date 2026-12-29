# demo-data

离线体验用的是仓库里已经有的切开结果，不再另下大文件。

- 工作台静态切片：`web/public/regions/`
- GBZ 走法：`web/public/regions/<id>.walks.json`。C4 为 inline；其余人类窗口的路径体在 `*.walks.paths.json`
- 同源数字：`results/<id>/`
- 启动：`docs/usage.md` 里的 `npm run dev` 或 `panloom serve`

人类 SV rGFA 切片的 `path_count` 仍是 0。GBZ 窗口已经抽出走法，名字是 `thread_i`，SAMPLE 未映射。不要把 `thread_i` 当成样本名。
