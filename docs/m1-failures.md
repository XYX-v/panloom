# M1 误判（大肠杆菌探索）

OOF 阈值 0.5。共 101 条错误（假阳性 56，假阴性 45）。下列 30 条按 |p−0.5| 分层，覆盖株、类型和 100 kb 区块。

| strain | pos | block | kind | error | y | p | occ_mean | span | reason |
|---|---|---|---|---|---|---|---|---|---|
| IAI39 | 4056453 | 40 | del | fn | 1 | 0.0294 | 0.0 | 172 | uncovered deletion scored below 0.5 |
| EDL933 | 4295985 | 42 | del | fp | 0 | 0.9701 | 0.0 | 450 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| TW14359 | 4295985 | 42 | del | fp | 0 | 0.9701 | 0.0 | 450 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| ED1a | 1610667 | 16 | del | fp | 0 | 0.9661 | 0.0 | 2535 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| EDL933 | 1031620 | 10 | ins | fp | 0 | 0.9653 | 3.038 | 0 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| UTI89 | 4249332 | 42 | ins | fn | 1 | 0.0455 | 6.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| APEC O1 | 4249332 | 42 | ins | fn | 1 | 0.0455 | 6.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| CFT073 | 344170 | 3 | del | fn | 1 | 0.0458 | 0.0 | 835 | uncovered deletion scored below 0.5 |
| E2348/69 | 4249332 | 42 | ins | fn | 1 | 0.0522 | 6.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| ED1a | 4249332 | 42 | ins | fn | 1 | 0.0522 | 6.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| SE15 | 4249332 | 42 | ins | fn | 1 | 0.0522 | 6.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| SE15 | 3556244 | 35 | del | fn | 1 | 0.057 | 0.0 | 3247 | uncovered long deletion scored below 0.5; span alone is not the label |
| E2348/69 | 411103 | 4 | del | fn | 1 | 0.0574 | 0.0 | 102 | uncovered deletion scored below 0.5 |
| 536 | 15389 | 0 | del | fn | 1 | 0.09 | 0.0 | 1349 | uncovered long deletion scored below 0.5; span alone is not the label |
| UTI89 | 15389 | 0 | del | fn | 1 | 0.09 | 0.0 | 1349 | uncovered long deletion scored below 0.5; span alone is not the label |
| APEC O1 | 15389 | 0 | del | fn | 1 | 0.09 | 0.0 | 1349 | uncovered long deletion scored below 0.5; span alone is not the label |
| ED1a | 15389 | 0 | del | fn | 1 | 0.09 | 0.0 | 1349 | uncovered long deletion scored below 0.5; span alone is not the label |
| Sakai | 780901 | 7 | del | fp | 0 | 0.8997 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| CFT073 | 780901 | 7 | del | fp | 0 | 0.8997 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| E2348/69 | 780901 | 7 | del | fp | 0 | 0.8997 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| 55989 | 253042 | 2 | ins | fn | 1 | 0.1004 | 1.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| HS | 377368 | 3 | ins | fn | 1 | 0.1368 | 2.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| IAI39 | 780901 | 7 | del | fp | 0 | 0.8051 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| 536 | 780901 | 7 | del | fp | 0 | 0.8051 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| UTI89 | 780901 | 7 | del | fp | 0 | 0.8051 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| APEC O1 | 780901 | 7 | del | fp | 0 | 0.8051 | 0.0 | 98 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| 536 | 2857137 | 28 | ins | fn | 1 | 0.2054 | 1.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| TW14359 | 3756624 | 37 | ins | fp | 0 | 0.7605 | 7.0 | 0 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |
| IAI39 | 937246 | 9 | ins | fn | 1 | 0.2548 | 4.0 | 0 | uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix |
| 55989 | 3303374 | 33 | ins | fp | 0 | 0.6959 | 2.0 | 0 | type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match |

完整表在 `results/models/m1_failures.json`。occupancy 不是独立队列。
