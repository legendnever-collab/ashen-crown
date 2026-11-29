# Ashen Crown v2.9.0 — 휴대폰 음악과 전투 준비

휴대폰에서는 첫 탭 뒤 내장 연주를 시작합니다. 음악 / 효과음의 **호환 재생**에서 합성 연주와 전환할 수 있습니다. 배치 화면에서 적 레벨과 고원 작전 결과를 확인하고, 이동 확정 전에 일기토 상대를 볼 수 있습니다. 휴대폰에서 지형이 사라지던 문제는 모든 전장에서 막았습니다(검토 후 수정, D-164). [릴리스 노트](docs/v2.9.0/RELEASE_NOTES.md) · [플레이 검증](releases/Ashen_Crown_v2.9.0_Test_Report.md)

- [Standalone HTML](releases/Ashen_Crown_v2.9.0.html)
- [Source ZIP](releases/Ashen_Crown_v2.9.0_Source.zip)

The full four-act, 30-mission campaign (v1.0.0) on the v2.0 battle system (eight classes, six stats, big maps for all 30 missions), with taverns and hires, the world map, small villages, duels in their own window (v2.1–v2.2), AVIF paintings under a size budget (v2.2.1) 어려움 re-measured (v2.3.0) the ACT II villages with the rescued 군나르 (v2.3.1) the first four ACT III big maps (v2.4.0) and the rest with the ACT III villages and the rescued 마렌 (v2.4.1).

**v2.9.0 and v2.8.0 were merged on 2026-11-29 with v2.7.1 (PRs #46–#48, D-164)** — v2.8.0: M01's first turn and M06's threat view ([QA](releases/Ashen_Crown_v2.8.0_Test_Report.md)).

**v2.7.1 「게시판 그림과 마무리」 was merged on 2026-11-29 (PR #46, D-164)** — the painted request board, 어려움 M06 retuned, the large towns' place names matched to the story, the archive brought up to date ([release notes](docs/v2.7.1/RELEASE_NOTES.md)). **v2.7.0 「맞는 길, 운, 마을의 얼굴」 was merged on 2026-11-23 (PR #45, D-160)** — M06 climbs south to north and its refugees arrive, 「연속 공격」 by 운 and a new accessory shown in the forecast, the request board in the village square with the county clerk, better-dressed tavern guests, dialogue directions matched to the big maps ([release notes](docs/v2.7.0/RELEASE_NOTES.md)). **v2.6.1 「한 칸에 한 사람」 was merged on 2026-11-23 (PR #44, D-156)** — every figure one tile tall (and alike in duels), music with a stereo field, variation and battle intensity, the EXP text without the gap, fire that stays only in forests and burns for 20% of its hit, the minimap and drag to move big maps, a full-screen button, story choices drawn alike, rumours in towns with someone worth meeting, sorties of 6–8 by the map ([release notes](docs/v2.6.1/RELEASE_NOTES.md)). **v2.6.0 「지형과 성장」 was merged on 2026-11-22 (D-154)** — forests stop foot soldiers and shut out riders, fire is damped at the water's edge, EXP by the level gap ([release notes](docs/v2.6.0/RELEASE_NOTES.md)). **v2.5.2 was merged with it** — a small update: town clicks walk and talk or open, a click during a walk replaces it, the purchase window fits the screen, doors matched to the paintings, no hero names in shops. v2.5.1 was merged on 2026-11-22 (D-147). Release candidates are never merged before the user plays and approves them. Earlier builds are GitHub Releases (releases/ARCHIVE.json; D-134).

- [v2.7.1 Standalone HTML](releases/Ashen_Crown_v2.7.1.html)
- [v2.7.1 Source ZIP](releases/Ashen_Crown_v2.7.1_Source.zip)
- [QA report](releases/Ashen_Crown_v2.7.1_Test_Report.md)
- [SHA256 manifest](releases/Ashen_Crown_v2.7.1_SHA256SUMS)
- [Release notes](docs/v2.7.1/RELEASE_NOTES.md) / [v2.7.0 notes](docs/v2.7.0/RELEASE_NOTES.md) / [v2.7 design](docs/v2.7.0/MAJOR_UPDATE_DESIGN.md) / [v2.6.1 notes](docs/v2.6.1/RELEASE_NOTES.md) / [v2.6.0 notes](docs/v2.6.0/RELEASE_NOTES.md) / [v2.5.2 notes](docs/v2.5.2/RELEASE_NOTES.md) / [v2.5.1 notes](docs/v2.5.1/RELEASE_NOTES.md) / [v2.5 design](docs/v2.5.0/ACT4_MAPS_DESIGN.md) / [v2.4 design](docs/v2.4.0/ACT3_MAPS_DESIGN.md) / [v2.3 design](docs/v2.3.0/ACT2_MAPS_DESIGN.md) / [v2.0 design](docs/v2.0.0/REFORM_DESIGN.md)
- [Developer entry](AGENTS.md) / [current status](docs/handoff/CURRENT_STATUS.md)

Play: WASD/arrows or held D-pad in town; click map/NPC/door. Talk to Lia's war table to start the next operation; in the War Council drag heroes between reserve and sortie (or select + arrow; Erik always deploys), then place them on the blue tiles. In battle tap a hero → 이동/공격/스킬/도구/대기/상태; 이동 shows the reachable cells; tap a target to preview and tap it again (or 행동 확정) to act.

Save schema 7 migrates 0–6 (real v0.3.3 saves are tested: village, mid-battle, M03 aftermath). Gold, growth, inventory, equipment, rewards, story flags, choices and relationships are preserved. Text backup/restore in the menu. Query ?debugMap=1 enables developer map diagnostics; absent in ordinary play.

Build `npm ci && npm run build`. Verify `npm test`, the balance scripts (balance, campaign-balance, m05/m06/act1-balance), the browser suites and `python scripts/verify-release.py`. Native phones, other browser engines and storage eviction are not yet verified. Documentation and four-act canon are in docs/.
