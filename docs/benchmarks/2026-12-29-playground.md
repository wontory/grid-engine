# Playground results

- Date: 2026-12-29
- Browser: headless Chromium 161 at 1600×1000, 60 Hz
- CPU: Apple M1 Pro (10 threads)
- Memory: 16 GB
- Build: production build, served by `vite preview`
- Note: Other applications were open during the runs.

## Custom functions, 200K rows, with the worker

Five runs in ms, each on a new engine.

| Case | First | Repeat |
| --- | --: | --: |
| Filter, built-in `between` (price) | 50 / 46 / 43 / 45 / 46 | 34 / 31 / 29 / 32 / 38 |
| Filter, registered `inRange` (quantity) | 128 / 112 / 113 / 111 / 151 | 76 / 78 / 76 / 84 / 125 |
| Filter, built-in `contains` (trader) | 49 / 43 / 45 / 45 / 44 | 43 / 33 / 31 / 32 / 31 |
| Sort, built-in (symbol) | 111 / 96 / 94 / 103 / 102 | 106 / 97 / 93 / 94 / 95 |
| Sort, registered `deskPriority` (desk) | 280 / 274 / 265 / 272 / 287 | 175 / 165 / 174 / 174 / 198 |
| Global search, registered `tradeSearch` | 234 / 219 / 229 / 228 / 230 | 139 / 156 / 133 / 151 / 145 |
| OR rule (`customFilters` closure) + price | 31 / 27 / 32 / 31 / 30 | 35 / 31 / 31 / 44 / 32 |
| Inline `filterFn` closure (trader starts with) | 111 / 113 / 97 / 109 / 110 | 120 / 173 / 131 / 130 / 120 |
| Registered direction-aware sort (odd lots last) | 574 / 640 / 602 / 598 / 625 | 517 / 661 / 513 / 540 / 571 |

## Custom functions, 200K rows, without a worker

Five runs in ms, each on a new engine.

| Case | First | Repeat |
| --- | --: | --: |
| Filter, built-in `between` (price) | 31 / 30 / 30 / 29 / 28 | 32 / 32 / 32 / 32 / 32 |
| Filter, registered `inRange` (quantity) | 109 / 107 / 106 / 106 / 106 | 109 / 100 / 101 / 109 / 108 |
| Filter, built-in `contains` (trader) | 36 / 33 / 33 / 33 / 33 | 35 / 32 / 34 / 33 / 34 |
| Sort, built-in (symbol) | 95 / 100 / 95 / 100 / 93 | 99 / 90 / 94 / 97 / 102 |
| Sort, registered `deskPriority` (desk) | 334 / 315 / 310 / 326 / 325 | 208 / 202 / 196 / 204 / 252 |
| Global search, registered `tradeSearch` | 95 / 102 / 98 / 92 / 101 | 85 / 92 / 87 / 84 / 91 |
| OR rule (`customFilters` closure) + price | 27 / 26 / 28 / 27 / 27 | 30 / 29 / 29 / 29 / 28 |
| Inline `filterFn` closure (trader starts with) | 106 / 103 / 104 / 110 / 104 | 128 / 129 / 132 / 139 / 128 |
| Registered direction-aware sort (odd lots last) | 542 / 551 / 587 / 675 / 571 | 435 / 429 / 464 / 531 / 446 |

## Custom functions, 1M rows, with the worker

Five runs in ms, each on a new engine.

| Case | First | Repeat |
| --- | --: | --: |
| Filter, built-in `between` (price) | 129 / 116 / 116 / 111 / 111 | 91 / 93 / 93 / 77 / 90 |
| Filter, registered `inRange` (quantity) | 585 / 578 / 575 / 559 / 567 | 439 / 436 / 318 / 435 / 448 |
| Filter, built-in `contains` (trader) | 174 / 165 / 158 / 168 / 164 | 83 / 80 / 101 / 81 / 79 |
| Sort, built-in (symbol) | 487 / 464 / 477 / 469 / 469 | 443 / 423 / 431 / 437 / 422 |
| Sort, registered `deskPriority` (desk) | 1,336 / 1,268 / 1,313 / 1,275 / 1,330 | 838 / 802 / 810 / 808 / 793 |
| Global search, registered `tradeSearch` | 3,526 / 4,564 / 3,497 / 5,014 / 3,779 | 693 / 652 / 616 / 619 / 645 |
| OR rule (`customFilters` closure) + price | 86 / 86 / 92 / 84 / 79 | 102 / 103 / 112 / 106 / 101 |
| Inline `filterFn` closure (trader starts with) | 547 / 558 / 604 / 569 / 542 | 549 / 546 / 590 / 607 / 550 |
| Registered direction-aware sort (odd lots last) | 3,024 / 3,031 / 3,098 / 3,046 / 3,170 | 2,770 / 2,794 / 2,848 / 2,782 / 2,801 |

## Custom functions, 1M rows, without a worker

Five runs in ms, each on a new engine.

| Case | First | Repeat |
| --- | --: | --: |
| Filter, built-in `between` (price) | 85 / 80 / 84 / 80 / 80 | 94 / 101 / 93 / 100 / 100 |
| Filter, registered `inRange` (quantity) | 578 / 610 / 634 / 614 / 591 | 445 / 433 / 456 / 467 / 457 |
| Filter, built-in `contains` (trader) | 125 / 116 / 115 / 118 / 114 | 106 / 106 / 106 / 109 / 108 |
| Sort, built-in (symbol) | 528 / 608 / 600 / 552 / 611 | 512 / 576 / 580 / 576 / 589 |
| Sort, registered `deskPriority` (desk) | 1,707 / 1,818 / 1,808 / 1,799 / 1,840 | 1,076 / 1,063 / 1,104 / 1,091 / 1,213 |
| Global search, registered `tradeSearch` | 651 / 546 / 591 / 550 / 557 | 522 / 488 / 525 / 506 / 498 |
| OR rule (`customFilters` closure) + price | 64 / 63 / 68 / 63 / 70 | 79 / 78 / 78 / 78 / 78 |
| Inline `filterFn` closure (trader starts with) | 646 / 585 / 738 / 632 / 612 | 621 / 596 / 576 / 605 / 596 |
| Registered direction-aware sort (odd lots last) | 3,542 / 3,341 / 3,261 / 3,574 / 3,508 | 3,099 / 2,796 / 2,718 / 3,091 / 2,722 |

## Scrolling, 1M rows

Frame times in ms, the intervals between animation frames.

| Case                        | Run | Frames | Median |  p95 | Longest | Over 20 ms |
| --------------------------- | --: | -----: | -----: | ---: | ------: | ---------: |
| vertical, 400 px per frame  |   1 |    120 |   16.7 | 16.7 |    16.8 |          0 |
| vertical, 400 px per frame  |   2 |    120 |   16.7 | 16.7 |    16.8 |          0 |
| vertical, 400 px per frame  |   3 |    120 |   16.7 | 16.8 |    33.4 |          2 |
| horizontal, 60 px per frame |   1 |     60 |   16.7 | 16.8 |    16.8 |          0 |
| horizontal, 60 px per frame |   2 |     60 |   16.7 | 16.8 |    16.8 |          0 |
| horizontal, 60 px per frame |   3 |     60 |   16.7 | 16.7 |    16.8 |          0 |

- Screenshots with missing rows during a fast wheel at 4× CPU slowdown: 0 of 14. With the rows hidden on purpose, the same check reports all 19 rows as missing.
- Last row reached by scrolling to the end: id 999,999.
