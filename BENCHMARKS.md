# ValueFindr performance benchmarks

Measured on 2 December 2026 with Node.js 24.22.3 and a local SQLite file on Windows. Results use synthetic workloads. Before refers to the initial V1 build. After refers to the expanded build with indexed lookups, grouped comparable sales, and targeted export queries.

| Workload | Products | Listings | Asking-price observations | Sale records | Branch inventory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small | 30 | 800 | 1,600 | 600 | 100 |
| Medium | 150 | 5,000 | 10,000 | 3,680 | 480 |
| Large | 400 | 16,000 | 32,000 | 13,500 | 1,500 |

## Median latency in milliseconds

| Operation | Small before → after | Medium before → after | Large before → after |
| --- | ---: | ---: | ---: |
| Dashboard and chart calculation | 31.31 → 5.41 | 2,019.54 → 31.69 | 11,251.80 → 116.23 |
| Workspace snapshot API and parsing | 37.07 → 30.94 | 616.39 → 185.49 | 902.63 → 668.35 |
| Asking-price history CSV | 47.53 → 8.47 | 4,827.66 → 153.91 | 53,335.95 → 259.82 |
| Branch inventory CSV | 17.89 → 3.19 | 145.80 → 7.35 | 446.96 → 16.90 |
| Branch performance and stock ageing API | New → 2.83 | New → 4.05 | New → 6.82 |
| Valuation API | 4.57 → 2.73 | 5.37 → 2.71 | 8.14 → 2.55 |

The 315 timed samples comprise seven measurements per comparable operation, 21 for valuation, and seven for the new branch performance endpoint on each workload and applicable build. A warm-up preceded each measurement group. The dashboard test times computation and HTML generation. Browser layout and production networking are outside that measurement. The API timings include loopback transport and response parsing. Windows host load varied between samples. The full workspace snapshot is still the slowest median operation on the updated large dataset.

Run **node bench/run.mjs large 7 results.json** from the project folder to repeat the large-workload benchmark. Use **small** or **medium** to change the fixture size. PostgreSQL and Docker need separate deployment verification.
