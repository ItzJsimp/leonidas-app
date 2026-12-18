# Health score

The score is 100 minus the penalties below. The lowest score is 0. The script `scripts/health-snapshot.ps1` applies these numbers. Change both together.

| Check | Penalty |
| --- | --- |
| A drive under 10% free | 20 |
| A drive under 20% free | 10 |
| Memory commit over 85% | 15 |
| Memory commit over 70% | 5 |
| Uptime over 14 days | 5 |
| Pending reboot | 5 |
| Over 25 startup items | 10 |
| Over 15 startup items | 5 |
| Last boot over 120 s | 10 |
| Last boot over 60 s | 5 |
| A disk is not Healthy | 25 |
| Any WHEA hardware error in 30 days | 15 |
| Any Event 41 in 30 days | 10 |
| Defender real-time protection off | 10 |
| User temp folder over 5 GB (`-IncludeTemp`) | 3 |

Severity: a penalty of 15 or more is high. Any other penalty is medium. Zero is ok.

Read the score like this: 90 or more is healthy. 70 to 89 needs a look. Below 70 needs a fix pass. The score is a guide. A single high finding matters more than the total.
