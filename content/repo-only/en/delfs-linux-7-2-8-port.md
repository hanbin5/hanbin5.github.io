---
title: "Porting DeLFS to Linux 7.2.8"
dek: "A write-up of the team project that moved the Linux 6.6.8 implementation of DeLFS, a many-core log-structured file system, to the 7.2.8 kernel: the parts I worked on, the 1.4× measurement over the original on a 128-core server (what was measured and how), and the items that fell short of the original."
date: 2026-12-12T09:04:00+09:00
category: "Log"
readtime: "30 min read"
tags:
  - delfs
  - linux-kernel
  - filesystem
publish: true
---

> [!tldr] At a glance
> DeLFS is a log-structured file system aimed at servers with many cores, and the published original implementation is based on Linux 6.6.8. In October–November 2026 the team moved it onto the f2fs code of Linux 7.2.8. I worked on porting the metadata path (part C), porting the calclock profiler, fixing `checkpoint.c`, merging the integration branch into main, the harness that compares the port with the original under the same conditions, and fixes to bottlenecks of the port.
> **Result: on the 128-core server, random-write throughput of the paper's fio workload reached 1.40× the original (6.6.8)** (SSD, 4,682 → 6,555 MiB/s, `write()` p99 latency 40.5 → 16 µs). The first port had been 0.53× of the original on the same server (4,781 → 2,533 MiB/s); 1.40× is the team's final build, measured on November 29 after the bottlenecks were found and fixed. Three of those bottlenecks are my commits: the free-space check that walked 768 cursegs on every write (73% of CPU time, 2,533 → 3,197 MiB/s), fields that shared one cache line (3,488 → 4,892 MiB/s, +40%), and extent nodes piling up so that a single `write()` stalled for 34 seconds (4,630 → 5,127 MiB/s, longest `write()` 34 s → 3 s). The three values are separately measured before/after pairs and cannot be multiplied, and 1.40× is the value of the whole build, including teammates' fixes (per-core counters and locks, dflush, parallel sync, and others). It is a median of 2 runs of the original against 1 run of the final build, so it is not a formal verdict; in the same build YCSB B was 0.20× of the original, and not every item reached the original's level.
> I checked correctness inside VMs with mount, fio, data hash comparison, and four recovery tests (these were not tests that actually cut the power). I applied the cache-line separation fix, which raised throughput the most in the ported version, to the original 6.6.8 tree as well, where I checked the struct layout and the behavior in a VM, but I have not yet measured the effect of that fix on the server.

## Background and goals

**DeLFS** is the file system proposed in "DeLFS: A Decentralized Log-Structured File System for Manycores" (OSDI '26). According to the paper's abstract, it decentralizes how metadata and data are organized and managed, and it removes global contention by splitting lock ownership with a distributed locking scheme that reflects the characteristics of a log-structured file system (LFS). It also raises concurrency by separating the critical path from the paths that can be deferred, and it was implemented in the Linux kernel. The abstract summarizes the results as outperforming F2FS, MAX, and F2FSJ by up to 4.34×, 4.29×, and 4.50× on a 128-core machine, and sustaining up to 2.00× higher performance than ScaleLFS. These numbers are the paper's; they are not measurements of the ported version discussed in this post.

The original implementation is public in the `syslab-CAU/DeLFS` repository. Its README introduces it as the source code and test scripts of DeLFS, presented at USENIX OSDI'26. It contains the Linux 6.6.8 kernel tree (`linux-6.6.8`), the module built on top of it (`module_DeLFS`), `delfs-mkfs`, the comparison targets `F2FSJ`, `ScaleCache`, `ScaleLFS`, and `MAX`, and filebench, fio, and RocksDB scripts.

The goal of this project was to move the 6.6.8-based implementation to the Linux 7.2.8 kernel. The ported version is a module (`delfs.ko`) that reapplies DeLFS's changes on top of the 7.2.8 `fs/f2fs` code, and on the kernel side it needs only a small patch to five writeback- and backing-dev-related files. Several places could not reuse the original code as it was. The table below collects the differences stated in the PR bodies and diffs; it is not an analysis of every change between the two kernels.

| Item | What changed in the port | Source |
|---|---|---|
| Dirty page throttling | The 6.6.8 module used a copy of about 290 lines of `balance_dirty_pages`. The ported version calls the kernel-exported `balance_dirty_pages_ratelimited_flags(BDP_ASYNC)` and, on `-EAGAIN`, restores two counters (`nr_dirtied`, `dirty_paused_when`). The 21 kernel exports that the copy required are no longer needed. | PR #3 |
| Scope of kernel changes | The kernel patch shrank from 14 files to 5 files (7 exports). The `conn_do_mount` hook that bypassed mount and the module-side `my_*` copies were not carried over. | PR #3 |
| Definitions shared by kernel and module | `struct wb_writeback_work` was moved to `include/linux/writeback.h`, and the `queue_io` export was renamed to `wb_queue_io` (the name collided with a static function in 7.2.8 `drivers/md/dm.c`). `nr_threads` was changed to `atomic_t`. | PR #3 |
| Write retry | PR #3 states that 7.2.8 has no `fio->retry` field, so the original GC's `target_only` condition cannot be used as it is. This GC part did not go into main; it was ported in `a583d0c7d` on a perf branch. | PR #3, commit `a583d0c7d` |
| Free-memory check | `nat_cnt[]`, which the 7.2.8-based f2fs read with `data_race(READ_ONCE())`, was changed to be read with `atomic_t` and `atomic_read`. | PR #5 |

## From 0.53× to 1.40×: five days of finding and fixing bottlenecks

This section follows the flow of the team-project presentation I gave in the course (Linux System and Its Application) on 2026-12-08, to show first how performance went up. The numbers and animations (videos made with Manim) come from that presentation; I did not use its slide images. The 1.40× and the cache-line numbers match the team repository's records (`perf-1129-final`, issue #11); values that exist only in the presentation, such as 0.53× and the before/after values of fixes 1 and 3, are marked as such. The conditions, the raw data, and the items that did not work out are in "Results" and "Limitations and what remains" below. The number colors follow the presentation: blue is the original, orange is the port (before the fix), and green is after the fix.

### Starting point: it built, but ran at half the original

When the first port (the merge of the four parts) was finished on November 16, the ported version built and mounted in VMs, but nobody had yet measured its performance on the lab's 128-core server. On November 25 the teaching assistant sent the server's measurements by email: stock F2FS about 1 GB/s, the original DeLFS about 4 GB/s, and our port about 2 GB/s. We were asked to analyze the cause and bring it up to around 4 GB/s, and the server was available only until November 29.

On the same server, with a freshly formatted NVMe, the values were 4,781 MiB/s for the original and 2,533 MiB/s for the port, **0.53×** (median of 7 runs of the original and 2 runs of the port; values from the presentation). Over the next five days I profiled, found the bottlenecks, and fixed them, and on November 29 the team's final build and the original were compared again on the same server and gave **1.40×** (original 4,682 → final build 6,555 MiB/s). The two values are measurements from different days with few repetitions, so they are not a formal verdict (see the conditions in "Results" below).

It helps to see briefly what DeLFS tries to change before looking at where the fixes landed. The video below shows all cores of F2FS lining up in front of one `curseg` (the current write position of the log) guarded by `curseg_mutex`, and DeLFS giving each core its own `curseg` and SSD region. The paper's values, as quoted in the presentation, are F2FS 1.05 GB/s and DeLFS 4.55 GB/s for 128-thread writes.

<video controls muted loop playsinline preload="none" poster="/figures/delfs-linux-7-2-8-port/s1-overview-poster.webp" width="1280" height="720" aria-label="Animation: in F2FS every CPU waits in front of one curseg_mutex to write to a single curseg; in DeLFS each CPU writes to its own curseg and SSD region">
  <source src="/figures/delfs-linux-7-2-8-port/s1-overview.mp4" type="video/mp4">
</video>

*Video 1. The difference between F2FS (one curseg and one lock) and DeLFS (per-core cursegs). An animation from the team presentation, drawing 4 cores instead of 128.*

### Fix 1. The check that walked 768 cursegs on every write (my commit `824fb3941`)

Every write checks whether there is enough free space. DeLFS has 6 cursegs per CPU, so at 128 cores one check has to read all 768, and in the profile on the 128-core server this computation (`__get_secs_required`) took **73% of CPU time**.

The original computation subtracts the remaining space of all cursegs from the number of dirty blocks, rounds node, dentry, and data up to sections separately, and checks whether the sum fits in the budget (the number of free sections minus the required amount and the reserved sections). The fix looks at an upper bound before walking.

- If the remaining space of the cursegs is not subtracted, the number of blocks needed can only grow.
- Rounding the three kinds up separately costs at most two sections more than rounding the sum up once.
- So if the sum of dirty blocks fits in (budget − 2) sections, the exact value cannot exceed the budget either, and skipping the walk gives the same conclusion.
- If the budget is smaller than 2, or the dirty blocks exceed (budget − 2) sections, that is, when space is tight, it counts exactly as before. GC also always uses the exact value when it decides how many sections it needs.

The result is server SSD throughput of 2,533 → 3,197 MiB/s (+26%). However, this 3,197 comes from a build that also contains the commit that skips the extent lookup (`75ad10af0`), and each build was measured only 2 times, so it cannot be called the effect of this fix alone. In a control experiment that changed only the space check (from the commit message), single-writer throughput rose by 6.6%, and the time per call went from about 236 ns to about 28 ns.

<video controls muted loop playsinline preload="none" poster="/figures/delfs-linux-7-2-8-port/s6-curseg-inspection-poster.webp" width="1280" height="720" aria-label="Animation: the check that walks six cursegs of every CPU on each write becomes 768 cursegs at 128 cores; after the fix it looks at an upper bound from the dirty block count and skips the walk">
  <source src="/figures/delfs-linux-7-2-8-port/s6-curseg-inspection.mp4" type="video/mp4">
</video>

*Video 2. The curseg check. The example uses 8 blocks per segment and 4 of the 128 CPUs.*

### Fix 2. Fields that shared one cache line (my commit `f62932776`)

A counter that every core increments by 1 on each block allocation (`allocated_data_blocks`) sat on the same 64-byte cache line as read-only values (`root_ino_num`, `blocks_per_seg`, and others). When one core incremented the counter, the copies of that line held by the other cores were invalidated, and cores that only wanted to read the unchanged values also took cache misses (false sharing). In the profile, one line reading `root_ino_num` took 11.2% of CPU time, and about 46% when the lines that read those fields are added up. The same layout exists in the original 6.6.8.

The fix does not split lines or gather the hot fields; it **puts the hot-written fields on a different cache line from the read-mostly fields**. Only the field order and alignment changed, and behavior, the on-disk format, and lock order are the same. It starts a new line in ten places in five structs.

| Struct | Where a new cache line starts |
|---|---|
| `f2fs_sm_info` | `curseg_lock` (the lock value, 56 B), then the read-mostly fields after it (from `seg0_blkaddr`) |
| `f2fs_sb_info` | `allocated_data_blocks` (8 B), the read-mostly fields (from `max_read_extent_count`), `user_block_count` and the block counters, `nr_pages[14]` (56 B), `alloc_valid_block_count` (a percpu_counter, about 40 B) |
| `sit_info` | `written_valid_blocks`, `dirty_sentries` (12 B) |
| `free_segmap_info` | `segmap_lock`, `free_segments`, `free_sections` (12 B) |
| `dirty_seglist_info` | `nr_dirty[8]` (32 B) |

`curseg_lock` is a read lock, but taking a read lock also changes the lock value, so I classified it as written. The cost is at most 63 bytes of gap per boundary, under 1 KB per mount. The field sizes in the table were computed from the type sizes in the source, not measured with `pahole`. With a single writer thread, where nothing is shared, throughput was the same before and after at 455 and 458 MiB/s, and on the 16-core VM the ratio was 1.002×.

The result is server SSD throughput of **3,488 → 4,892 MiB/s (+40%, medians of 7 and 16 runs)**, on par with the original's 4,781 MiB/s. On the RAM disk (128 jobs), which has no device limit, it was 4,623 → 9,527 MiB/s, 2.06×; with one thread the two builds were the same, and the gap opened from 16 threads (issue #11 records 4,598 → 9,499, slightly different). After this, a teammate continued in the same direction with stage 2 (splitting the counters and read locks that still moved between cores into per-core ones) and got 9,836 → 16,299 MiB/s (1.66×) on the RAM disk. The price of stage 2 is that a checkpoint must take all 128 locks, and in Filebench fileserver the checkpoint sometimes waited about 4 seconds, for a cause not yet known. Stage 2 was not measured separately on the SSD.

<video controls muted loop playsinline preload="none" poster="/figures/delfs-linux-7-2-8-port/s7-cache-line-poster.webp" width="1280" height="720" aria-label="Animation: in the private caches of four cores, a hot-written field invalidates a shared line, then hot-written and rarely written fields are moved onto different cache lines. The last frame shows SSD write throughput 3,488 to 4,892 MiB/s, original 6.6.8 at 4,781 MiB/s">
  <source src="/figures/delfs-linux-7-2-8-port/s7-cache-line.mp4" type="video/mp4">
</video>

*Video 3. Cache-line separation. An example drawing 4 of the 128 CPUs. The numbers on the last frame are the result above.*

### Fix 3. Extent nodes piling up so that one write() stalled for 34 seconds (my commit `ddf32a9ad`)

On the server, a single `write()` stalled for 6.7–34.3 seconds in 12 of 16 runs, and the stalled time equaled one direct reclaim done by that writer. Three things combined to cause it.

1. **Too many nodes pile up.** If blocks are written randomly for the first time, each block creates one extent node, so writing 275 GiB makes 29–42 million. This is upstream behavior, and because an extent tree has no fixed size, the nodes take more slab memory.
2. **Direct reclaim in 7.2.8 shares one walk.** In 6.6.8 a thread doing direct reclaim walks all cgroups from the root cgroup every time, but in 7.2.8 several writers share one cgroup walk, and when another writer finishes the walk, a writer leaves on the spot. When 128 writers reclaim at the same time, each walks almost no cgroups, cannot reach its target, and the reclaim priority falls to 0 within a few ms.
3. **The DeLFS shrinker is not cgroup-aware.** So it is called only when the walk passes the root cgroup, and the request size is twice the node count divided by 2 to the power of the priority. The writer that stalled for 34.3 seconds reached priority 0 within 3.6 ms of starting reclaim, and then, on its first pass through the root, was asked for 86.62 million nodes, twice the total. The shrinker finishes the request even after the reclaim target is met, so `write()` waited while that writer deleted nodes at 0.7–0.8 µs each (that single reclaim freed 770,432 pages).

The fix is one condition. Upstream already has a per-inode limit on the number of read extents (`max_read_extent_count`, default 10,240). It was added as a sysfs node in November 2024 by the commit [`009a8241a8e5`](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/commit/?id=009a8241a8e5), whose message gives as the reason a report that a tree with a huge number of nodes (a zombie tree of 1,086,911 nodes) causes slab fragmentation and an extremely long shrink. But this limit is checked only when an extent is split. Random writes to blocks written for the first time insert only a new mapping without splitting, so they never hit the limit. The fix **also checks the limit when a new mapping is inserted**, so a tree that is already full does not get a new mapping as a node unless it merges with a neighbor.

The reason it is safe: when a block address changes, (a) the old mapping of that range is removed from the extent tree, and (b) the new mapping is inserted as a node. (a) is essential so that no wrong address is returned, while (b) is only a cache so that the node page need not be looked up on the next read. (a) runs first without any condition, so there is no path that leaves a wrong mapping, and all that is lost is cache hits. Because the shrinker can remove nodes at any time, every place that reads the extent cache already handles a cache miss. Verification was a full crc32c comparison with 128 writers (8.38 million blocks on the RAM disk, 16.77 million on the SSD), a content comparison test with the limit lowered to 256, and a shutdown-recovery test after fsync in the full state, and all passed. The read cost was within ±1% on 4 KiB random reads in a VM; I did not measure reads right after a long sequential rewrite of a file that is at the limit. I do not know whether upstream left out the insert side on purpose: patches v1 and v2, the review, and the stable backport mail contain no discussion of it.

The same-day comparison on a freshly formatted SSD, 4 runs each:

| Metric | Before the fix | After the fix |
|---|---:|---:|
| Longest direct reclaim | up to 34.29 s (all 4 traced runs over 6 s) | 0.47 s or less (finished within 0.5 s) |
| Longest `write()` seen by fio | 6.7–34.3 s | 2.7–3.4 s |
| Median throughput | 4,630 MiB/s | 5,127 MiB/s (+11%) |
| Extent nodes | 29–42 million (43.31 million in the traced run) | stops at 10,240 per file; total about 1.25–1.31 million (about 1.1 million in the traced run) |

For reference, the original 6.6.8 had a longest reclaim of 0.18/0.22 s, a `write()` of 1.9/2.8 s, and 46–51 million extent nodes. The presentation explains why stalls were short in 6.6.8 even with that many nodes by the difference in the walk described in point 2. After the fix the reclaim priority still falls to 1–3, but there are few nodes to delete, so reclaim finishes quickly.

### The three fixes on one chart

![SSD write throughput of the DeLFS port. The first port is 2,533 MiB/s, 0.53× of the original's 4,781 MiB/s; the curseg-check fix goes from 2,533 to 3,197, the cache-line layout from 3,488 to 4,892, and the extent cap from 4,630 to 5,127 MiB/s](/figures/delfs-linux-7-2-8-port/fixes-en.svg)
*Figure 1. Before/after of the first port and the three fixes (fio 4 KiB random write, 128 jobs, SSD). The values were taken from the team presentation and the team repository's records.*

The three pairs were measured separately, on different days and builds, so +26%, +40%, and +11% cannot be multiplied into an overall effect. Fix 1 is 2 runs per build and includes `75ad10af0`, and the follow-up stage of fix 2 was not measured separately on the SSD. The overall effect is read from the 1.40× of the direct comparison between the final build and the original in "Results" below.

### Other fixes in the final build (teammates' work)

These are fixes the presentation did not cover separately. All are in the team's final build and are teammates' commits. The largest gains in write throughput were confirmed on the RAM disk, and there are no values measured one by one on the SSD.

| Fix | What it does | Measurement (conditions) |
|---|---|---|
| dflush baseline cache | In the per-`write()` check "has dirty data crossed the baseline?", the "still below" result is remembered per core for one tick. A side effect that made an occasional writer take over writeback was fixed in a separate commit. | RAM disk 16,299 → 22,254 MiB/s |
| Flush your own file first | A thread that sees the baseline crossed flushes the file it was writing first, instead of someone else's (an experimental commit). | RAM disk 21,918 → 30,082 MiB/s. I could not confirm a relation to the 20-second shared-file case in the remaining problems. |
| No global lock for an already-dirty inode | An already-dirty inode does not take the global lock. | Filebench fileserver 63,305 → 190,466 ops/s |
| fsync node hash | fsync finds node entries by a folio hash. | About 10% on the SSD; the time the checkpoint was busy 18–21 s → 8 s (measured on November 27 against the parity build) |
| Skipping empty bios | Explained below | fsync random write 1.804× |
| Parallel sync | Explained below | last `sync` 19.45 s → 10.5 s (SSD) |

**Skipping empty bios.** DeLFS keeps bios per core, dflush also writes other threads' files, and threads move between CPUs, so the pages of one file can be in the bio of any CPU. So the search used by fsync and others looked into the bios of every CPU, three temperatures each, 384 per type at 128 cores, taking a read lock on each one, and most were empty. The fix looks at `io->bio` without the lock first and skips it if it is empty. It is safe because `io->bio` changes only while the write lock is held (when the first page is put in and when it is submitted), and an empty bio has no pages waiting for submission, so searching under the lock would have found nothing either. In a paired comparison alternating with the parent commit within one boot, fsync writes at 32 jobs on the RAM disk were 1.804× (interval 1.675–2.220, 18 pairs) with system CPU 0.773×, while 128-job random writes (1.010×) and varmail (1.020×) showed no difference because the interval included 1 (6 pairs each). It was not measured on the SSD, where every fsync carries a device flush and the gain may be small.

<video controls muted loop playsinline preload="none" poster="/figures/delfs-linux-7-2-8-port/s8-empty-bio-poster.webp" width="1280" height="720" aria-label="Animation: fsync checks the per-core bios of every CPU one by one while holding locks; after the fix it looks without the lock first and skips empty bios">
  <source src="/figures/delfs-linux-7-2-8-port/s8-empty-bio.mp4" type="video/mp4">
</video>

*Video 4. Skipping empty bios. An example drawing 4 of the 128 CPUs.*

**Parallel sync.** Normal writes have each CPU write its own dirty pages to its own log. But `sync` goes through one writeback thread of the device (`sync_inodes_sb()`), and that thread wrote files one by one using only the curseg and bio of the CPU it runs on, so one core was at 100% for about 20 seconds. The fix splits the page range of one file during `sync` into at most 16 pieces (at least 2,048 pages, 8 MiB, per piece) and lets different CPUs write them to their own logs. It does not split when there are fewer than 4,096 dirty pages (16 MiB), and dflush, background writeback, and compressed, atomic, inline, verity, and quota files stay serial. The `sync` guarantee holds because the caller waits for all pieces with `flush_work` before it returns. Several threads running `writepages` on the same file already happens with dflush, and the folio lock and `folio_clear_dirty_for_io()` decide who writes, so even a page on a piece boundary is written once. The limits are clear: there is no A/B of this fix alone, and both commit messages say they were not yet tested on the fixed kernel. The last-`sync` times of the final build against the original (RAM disk 18.4 → 5.7 s, SSD 19.45 → 10.5 s) include other fixes as well, so they cannot be called the effect of this fix alone.

<video controls muted loop playsinline preload="none" poster="/figures/delfs-linux-7-2-8-port/s9-parallel-sync-poster.webp" width="1280" height="720" aria-label="Animation: sync writes only to the log of one core; after the fix the file is split and several CPUs write to their own logs at the same time, shortening the time">
  <source src="/figures/delfs-linux-7-2-8-port/s9-parallel-sync.mp4" type="video/mp4">
</video>

*Video 5. Parallel sync. The bars below are the last-`sync` times of the original and the final build (RAM disk, 18.4 s and 5.7 s).*

### Remaining problems

The presentation lists four remaining problems, which "Results" and "Limitations and what remains" below cover in more detail. YCSB B is 0.20–0.75× of the original depending on the setting, with only update requests waiting long, and the cause is unknown. When 64 threads write one file, the longest `write()` is 20 seconds, longer than the original's 0.2–0.3 seconds. The p99 latency on the RAM disk rose from 41 µs to 144 µs because of waiting on the kernel's `lru_lock`. And the recovery-order problem of replaying the per-CPU node logs in CPU-number order is inherited from the original DeLFS.

## Project and team

The [team repository](https://github.com/hanbin5/DeLFS-with-yongseok) was created by forking the original repository on 2026-10-05. Its layout is as follows.

- `DeLFS/linux-6.6.8`, `DeLFS/module_DeLFS`: the original kernel tree and module (the comparison baseline).
- `DeLFS/linux-7.2.8`: the 7.2.8 kernel tree with the five-file patch (`fs/fs-writeback.c`, `include/linux/writeback.h`, `include/linux/backing-dev-defs.h`, `mm/page-writeback.c`, `mm/backing-dev.c`).
- `DeLFS/module_DeLFS-7.2.8`: the ported module based on 7.2.8. It builds as `delfs.ko`.
- `env-guide/`: a guide to the build, VM, and measurement environment, and scripts.

According to the repository records, the schedule was as follows. October 5: fork. November 2: environment guide document (PR #1). November 8: the 7.2.8 tree was brought in. November 15–16 (UTC): the per-part PRs and PR #9 were merged. After that, from November 24 to 29, performance fixes and measurements were done on `perf/*` branches. The performance fixes and measurement documents exist only on `perf/*` branches, without PRs, and the last commit on main is the merge of PR #9.

| Who | What | Basis |
|---|---|---|
| Team | Ported part A (per-core curseg, checkpoint, allocation), part B (SIT, GC), and part D (I/O path) | PR #2, #4, #3 |
| Team | Fixed the `io_list` registration-order bug exposed by integration testing | PR #6 |
| Team | 128-core server measurements, listing bottleneck candidates, per-patch A/B, YCSB B investigation | Issues #10, #12, #13, #15, `env-guide/perf-*` |
| Me | Ported part C (metadata). A teammate opened and merged the PR, and I wrote the commits | Commits `73a14c5b7`, `8abf28c95` of PR #5 |
| Me | Ported calclock | PR #7, commit `99f6c45e6` |
| Me | Fixed the orphan offset and `inode_lock` in `checkpoint.c` | PR #8, commit `7d079c5d9` |
| Me | Merged the integration branch `linux-7.2.8` into main | PR #9, merge commit `5d3709db1` |
| Me | The paired original/ported comparison harness and the performance fixes to the ported version | Commits `a917e6176`, `824fb3941`, `75ad10af0`, `c070d9b59`, `636a37d12`, `a957c5cc8`, `f62932776`, `ddf32a9ad` |
| Me | Applied the cache-line separation fix to the original 6.6.8 tree and verified it | Issue #11 |

The merge commit of PR #3 (`58d30b006`) is also recorded under my name, but the changes in that PR are a teammate's.

## Approach

### Part split and integration flow

The team repository's README and PR bodies split the port into four parts.

| Part | Scope | PR | Branch |
|---|---|---|---|
| A | Per-core curseg (the log segment currently being written), checkpoint save and restore, segment allocation | #2 | `port/a-foundation` |
| B | Per-core SIT (segment information table), dirty and prefree lists, discard, per-core GC, deLLC (`oldinv.c`) | #4 | `port/b-segment-state` |
| C | Metadata: NAT (node address table) and free nid, extent cache, recovery | #5 | `port/c-metadata` |
| D | I/O path: dflush (direct flush), serialization-free, per-core bio, `gc_lock` at umount | #3 | `port/d-io-path` |

Each part was developed on a `port/*` branch and gathered into the `linux-7.2.8` integration branch through a PR. PRs #2–#8 were merged on November 15–16 (UTC), and on November 16 PR #9 (`linux-7.2.8` → main, 33 commits) brought them into main.

The difficulty with this approach was that the parts depend on each other, which made them hard to verify separately. B compiles only with A's per-core curseg, and even with A, B, and D combined, the global `CURSEG_I()` calls that remained in C (5 places in `node.c`, 3 in `recovery.c`, 1 in `debug.c`) caused a NULL dereference in `scan_curseg_cache` during mount. So each part's PR confirmed the build and insmod/rmmod, and the tests that needed mount were done on a build with D alone (PR #3) or a build in which the other parts were filled in with a reference implementation (PR #4).

In the first integration test after C was merged (mkfs, mount, and 4-thread fio on a 4-core VM), the error `Inconsistent error blkaddr … sit bitmap:0` appeared. The cause was an ordering in `f2fs_allocate_data_block()` that put the write I/O information (`struct f2fs_io_info`, variable name `fio`) on `io_list` before the SIT update. The fix (PR #6, team) moves the `io_list` registration in front of `f2fs_up_read(&SM_I(sbi)->curseg_lock)`, as in 6.6.8. With 16 threads × 512M writes, errors appeared in both runs before the fix (209 and 211 occurrences), and there were 0 in all 3 runs after it. With 4 threads × 1G it did not reproduce even before the fix. This bug only showed up after integration.

The port also exposed several problems that were present in the original too. PR #2 for part A fixed 6 problems along the way (for example, `max_orphans` not taking the core count into account, which could overflow the checkpoint pack, and `destroy_curseg` not freeing the per-core arrays), and PR #4 for part B did not fix but recorded items it put on the team's bug list (the GC ioctl that takes `gc_lock` and never releases it, `oldinv_exit` running after the SIT is freed at umount, and so on).

### Places that had to be ported by hand on 7.2.8

The original DeLFS is code that modified the F2FS of 6.6.8. The port copied `fs/f2fs` of 7.2.8 as it was to use as the starting point, and reapplied only what DeLFS had changed on top of it, function by function. Comparing the 6.6.8 F2FS with the original DeLFS shows what DeLFS changed (about 11,300 lines), and comparing the 6.6.8 and 7.2.8 F2FS shows what upstream changed in between. The work was divided into four parts by data structure rather than by file (the table above), started on November 9 and merged on the 16th. The outcome was one `delfs.ko` module, with changes to 37 module files (+6,937/−1,944 lines) and 5 kernel files (+56 lines) (totals from the presentation).

Most of it was mechanical copying: DeLFS's lines stayed and only the calls into F2FS were adapted to 7.2.8. Three kinds of things changed.

- **Function arguments**: `__lookup_nat_cache`, which finds a NAT cache entry, takes one more flag argument since 6.17.
- **Macros**: `MAX_NAT_JENTRIES`, which gives the remaining slots in the NAT journal, takes `sbi` as well since 7.0.
- **Struct members**: since 7.0 the size of a summary block can vary with the block size, so the footer member is gone and its position is computed by the `sum_footer` macro.

Where changes in the 7.2.8 F2FS collided with DeLFS's changes, they had to be ported by hand. The presentation shows the five most important of them in two kinds. The five below are in parts A, B, and D, that is, teammates' parts, not my part (C). All were handled in the first port of November 16, before the lab server was used.

**First, places where taking the 7.2.8 code as it is would silently break DeLFS's rules.** These are the kind that compiles and passes functional tests, so they do not show up.

1. **Range invalidation (part B).** `f2fs_invalidate_blocks` marks blocks that are no longer used as invalid in the SIT. DeLFS divides the segments into as many contiguous regions as there are cores and gives each region its own SIT lock, with two rules: a SIT entry is modified under the lock of the core that owns that segment, and a thread holds only one SIT lock at a time (holding two at once can deadlock). In 6.6.8 this function received a single block, so one lock of the owner core was enough. In 7.2.8 it became a range function taking a start address and a count (6.14), and it wraps the whole loop over segments in one lock. Used as it is, the lock of the first segment's owner core wraps the entire loop, so when the range crosses a region boundary, the SIT of core 1's region would be modified under core 0's lock while another thread holding core 1's lock could modify the same entry. Ranges rarely cross a boundary, so functional tests did not expose it either. I moved the lock inside the loop so that each segment takes its owner core's lock, modifies, and releases. It was found in the trial port of November 2 and written into the bug list, and fixed in the part B port of November 15.
2. **Handling an empty log (part A).** The segment a curseg is currently writing is in use, so it is excluded from GC targets and does not return to the free segments even when it becomes empty. Stock F2FS has only 8 cursegs and decides whether a segment is in use by comparing its number, but DeLFS has more than a thousand at 128 cores, so each segment has a counter `curseg_refs` that counts the logs writing to it (when a log switches segments, the new segment goes up by 1 and the old one down by 1, and above 0 means in use). When free sections run out, 7.2.8 returns an error and turns that log into an empty log (a change from 6.9). Upstream compares numbers, so just clearing the number is enough, but in DeLFS leaving it as it is keeps the counter at 1 and that segment stays in use forever. It is neither collected by GC nor reused, and space silently shrinks. 6.6.8 has no path that empties a log, so this is easy to miss when porting from the original alone. I made `release_curseg`, which first lowers the counter and then does the same field initialization as 7.2.8, and used it in the two places where 7.2.8 empties a log (a failed new-segment allocation and the end of a pinned section). It was not a bug that actually fired; it was prevented in advance while porting.
3. **The exit of one-time GC (part B).** `gc_lock` is a read-write lock that keeps GC and checkpoints from running at the same time. In stock F2FS the caller of GC takes it for writing and `f2fs_gc` releases it at `stop` at the end, so only one GC runs at a time. In DeLFS `f2fs_gc` takes it for reading inside, so several cores run GC at the same time in their own regions, and every exit path releases the lock it took. A checkpoint takes it for writing, so it waits until all running GCs have released it. 7.2.8 has a one-time GC for zoned devices (added in 6.12), and its exit goes straight to `stop`, trusting the 7.2.8 rule "the lock is released at `stop`". When `f2fs_gc` was moved and this line was taken as it was, only this exit left while still holding the read lock, and then the next checkpoint waits forever for the write lock and the file system hangs. One-time GC is enabled only on zoned devices and DeLFS does not support zoned, so it was never actually hit. It was found in the part B review on November 15 and fixed so that this exit also releases the lock (the freeze check added in 7.1 was placed at the very top of the retry loop, before the lock is taken, so there is no lock to release).

**Second, places where DeLFS's feature attached to a spot that was changed or newly created in 7.x, so the feature had to be rebuilt on the 7.2.8 interface.**

4. **New submit functions for per-core bios (part D).** F2FS gathers write requests in a bio and sends them together, each bio slot has an `io_rwsem` lock, and the paper names this lock as the next bottleneck after the curseg lock. DeLFS keeps the bios per CPU so CPUs do not contend for the same lock. In return, when a request comes to send the bio that holds a particular folio, it does not know which CPU's bundle has it and must search all CPUs, and the original changed the function that finds a bio that way. 7.0 and 7.2 added two submit functions that 6.6.8 did not have. `f2fs_submit_merged_write_folio` finds and sends only the bio holding a folio before waiting for that folio's write to complete, and `f2fs_submit_all_merged_ipu_writes` sends all in-place-update write bios right before GC is called when space runs out. They did not exist in the original, so they had no per-core handling either. Part D started from the 7.2.8 functions, turned the single bundle into per-CPU bundles, and wrapped them in a CPU loop (the first function passes -1 in the cpu slot to search all CPUs, and stops right away once it has found and sent). If it were missed, a folio in another CPU's bundle would not go out and the thread waiting for that write could hang, and if the 7.2 function were missed, a deadlock that upstream prevented could come back in DeLFS. The cost of searching all CPUs was later reduced by the empty-bio skip fix ("Other fixes in the final build" above).
5. **dflush and mount (part D).** dflush is a DeLFS feature that makes a writing thread do writeback directly when dirty pages exceed the limit, instead of sleeping while it waits for the flusher. With many cores and a fast SSD, one flusher cannot keep up, so the writing threads are mostly asleep. The 6.6.8 DeLFS copied the kernel's dirty check and writeback code into the module and modified the kernel so that the 21 kernel functions the copy calls were exported. In 7.2.8 the writeback internals changed and that copy could not be used as it was. The ported version calls `balance_dirty_pages_ratelimited_flags`, which the kernel already exports, with `BDP_ASYNC`, so that over the limit it returns `-EAGAIN` without sleeping, and the module does only the one thing in which the original's copy differed from the kernel (resetting the task counters before returning). The writeback loop was rewritten starting from the 7.2.8 `wb_writeback`. Mount went the same direction. The original put a hook in the kernel's `do_mount` and sent the mount path `/mnt/test` to a mount function copied into the module, while the ported version registers a file system type called `delfs` with the new mount API of 7.2.8 and uses the kernel's own mount and umount. So the kernel changes shrank to 5 files, 7 exports, and 56 lines. However, the retry rules of the 7.2.8 `wb_writeback` came along as well and became one cause of the first port being slow, which the presentation says was fixed separately later.

### Part C: NAT, extent cache, recovery

Part C covers the NAT cache and free nid management (`node.c`), the extent cache (`extent_cache.c`), and recovery (`recovery.c`). PR #5 touches 9 files with +1,095/−446 lines, and my commits are `73a14c5b7` ("[Feat] Port node.c", `node.c` +670/−250) and `8abf28c95` ("feat: part-c complete", 8 files +425/−196).

The original 6.6.8 module already had a design that split NAT and extents per core (`p_nat_root`, `p_nat_tree_lock`, `p_extent_list`, `nid_to_nat_cpu()`, and so on). The 7.2.8 f2fs has only global structures, so the work in this part was to reimplement the same design on top of the 7.2.8-based code. The changes that can be confirmed in the diff are as follows.

- The NAT trees and sets, the free nid trees and lists, and their locks (`nat_tree_lock`, `nid_list_lock`, and so on) were changed from global to per-core variables (`p_nat_root`, `p_nat_set_root`, `p_free_nid_root`, `p_nat_tree_lock`, `p_nat_entries`, `p_nat_list_lock`, `p_free_nid_list`, `p_nid_list_lock`). The remainder of the NAT block number divided by the number of online CPUs is the CPU that owns that entry (`nid_to_nat_cpu()`).
- The counters (`nat_cnt[]`, `nid_cnt[]`, `available_nids`, `free_nid_count`) were changed to `atomic_t`.
- `f2fs_try_to_free_nats()` now takes a CPU argument, and `f2fs_balance_fs_bg()` and the shrinker walk the per-core structures with `for_each_online_cpu`. The shrinker uses `trylock` on the per-core lists.
- The extent cache's LRU list and lock are also per-core (`p_extent_list`, `p_extent_lock`), and the number of buckets is `num_online_cpus()`.
- The global `CURSEG_I()` used in `node.c`, `recovery.c`, and `debug.c` was replaced with the per-core `WRAP_CURSEG_I(sbi, cpu)`. This change was needed because part A removed the global curseg array, and the NAT journal uses the per-core curseg.

### calclock: measurement points with the same names as 6.6.8

**calclock** is the per-CPU profiler the original used; it collects per-section elapsed time and call counts and prints them to dmesg when the module is unloaded (`rmmod delfs`). PR #7 (commit `99f6c45e6`, 18 files +1,164/−32 lines) moved it to the 7.2.8 module. It adds `calc/calclock.c`, `calc/calclock.h`, and `calc/README.md`, adds `make CALCLOCK=1` (`-DCONFIG_CALCLOCK`) to the `Makefile`, and places measurement points in 14 source files, including `checkpoint.c`, `data.c`, `node.c`, `segment.c`, `gc.c`, and `oldinv.c`. As in the original, it is off by default.

The structure is that each CPU holds a `struct calclock { ktime_t time; unsigned long long count; }`; `ktget()` takes the start time (`ktime_get_raw()`), and then `ktput(clocks, name)` adds the elapsed time to the current CPU's counter. When printing, `ktprint(depth, name)` sums over all online CPUs. The README explains that it uses per-CPU variables to reduce interference from nested profiling, and says the original's measurement points were kept under the same names so that dmesg outputs can be compared with each other.

How well the same names held, I checked by counting directly in the two module sources at main (`5d3709db1`). The names defined as measurement points (`KTDEF` and `KTDEFEX`) were the same, 120 versus 120, and the names that get printed (`ktprint`) were the same, 71 versus 71. But the `ktput` calls that actually add time differed a lot: 199 places (119 names) in the original and 134 places (110 names) in the ported version. In the ported version there are 9 names that are defined but have no `ktput` (`__x_dirty_segment`, `dirty_seglist_lock`, `get_valid_blocks`, `has_curseg_enough_space`, `io_schedule_timeout__balance_dirty`, `locate_1`, `sub_3`, `wb_check_old_data_flush`, `wb_check_start_all`). The reason for this difference is not in the records, so I do not guess at it. I have not separately checked whether a section with the same name always measures the same range of code in the two modules.

### checkpoint.c fixes (PR #8)

PR #8 (commit `7d079c5d9`, `checkpoint.c` +12/−6 lines) made two places match the original 6.6.8 module.

- `f2fs_recover_orphan_inodes()`: the start position of the orphan inode block area was changed from `__start_cp_addr(sbi) + 1 + __cp_payload(sbi)` to `+ 4 + …`, and the number of blocks from `__start_sum_addr(sbi) - 1 - …` to `- 4 - …`.
- `f2fs_update_dirty_folio()`: the range under which `inode_lock[type]` is held was narrowed so that it wraps only the `__add_dirty_inode()` call. Previously `inode_inc_dirty_pages()` was also inside the lock.

In both places the values and ranges are the same as the corresponding lines of the original module's `checkpoint.c`. The PR body and commit message do not state why the changes were made. Issue #12 says DeLFS writes the checkpoint block as 4 blocks (16 KiB), which seems to match `+4` and `−4`, but the basis is only that match, and I have not confirmed the reason.

### How correctness was checked

- **At the part-PR stage**: build errors and warnings and insmod/rmmod were checked. For part D, on a 4-core VM, mount/umount ×5, 4-job write + crc verification, fsync of 400 files and 21 directories, forced IPU + crc verification, and an md5 comparison after sync, umount, and mount (T1–T5) all passed (PR #3). For part B, on an 8 vCPU VM, `m1-test.sh` (3,202 checksums) and `multicore-check.sh` passed with 0 dmesg warnings (PR #4).
- **At the integration stage**: the mkfs, mount, and 4-thread fio test above found the PR #6 bug, and after the fix, 0 errors were confirmed in 3 runs of 16 threads × 512M writes.
- **Four recovery tests** (the harness I made): remount after a clean umount, killing the guest right after fsync, alternating checkpoint packs, and reclaiming an orphan inode (unlinked while still open). On a 16 vCPU VM, both the ported version and the original passed. Because the guest is killed, this is not a physical power-loss test.
- **Data integrity**: after umount and mount of the files written by 16 write threads, I compared the sha256 of the 16 files (issue #11, including the original 6.6.8 tree). The 128-core combined build passed a test that wrote 32 GiB and then compared, and an extent verification, and kernel warnings were 0 in every run.
- **Struct layout**: after the cache-line separation fix, struct sizes were checked with `pahole` (see the issue #11 section below).

### A harness that compares under the same conditions as the original

Commit `a917e6176` ("[Bench] Add matched 6.6.8/7.2.8 DeLFS parity harness", `env-guide/scripts/parity-*`) is the set of comparison scripts I made. It builds the 6.6.8 and 7.2.8 kernels and modules separately (with CALCLOCK on and off) and boots them with the same initramfs, which contains fio, Filebench, and YCSB (RocksDB). For each pair it creates a new 20 GiB virtual disk and alternates the run order of the original and the ported version. After validating the raw data, `parity-score.py` computes the per-pair ratios and an at-least-95% interval for the median (distribution-free; at least 6 pairs required). If the lower bound of the throughput-ratio interval is at least 0.95 and the upper bound of the p99 latency-ratio interval is at most 1.10, the result is PASS; otherwise it is INCONCLUSIVE.

### Commits that fixed bottlenecks in the ported version

When the paired comparison showed a place where the ported version was slower than the original, I isolated the cause and fixed it. The team's issue #10 is also a record of candidate causes that could make the 7.2.8 side slower (for example, 768 curseg reads per call at 128 cores, and `wb->nr_threads` sitting on the same cache line as `wb->list_lock`), listed from a code comparison. All the commits below are on `perf/*` branches and not on main.

| Commit | Problem | Fix |
|---|---|---|
| `824fb3941` | `has_not_enough_free_secs()` scanned the curseg of every CPU on each balance check (about 236 ns per call), which made single-write-thread randwrite slower than 6.6.8. | Computes a conservative upper bound first and skips the scan in most cases (about 28 ns per call). |
| `75ad10af0` | The read extent was looked up even when a preallocated block was overwritten with a whole page. | Skips the lookup in this case. |
| `c070d9b59` | RocksDB WAL writes waited for writeback of a partially written EOF folio (`f2fs_zero_post_eof_page` → `truncate_inode_partial_folio` → `folio_wait_writeback`). | Skips the truncate of an EOF tail that is already known to be zero. It was first tried on the `exp/verified-zero-tail` branch and then adopted. |
| `636a37d12` | In calclock ON builds, the original's measurement with the same name sits on a path that asynchronous writes do not pass through, so only the ported version executed two extra timing pairs per `write()`. | Moved the dflush measurement from every poll to the actual writeback section (the OFF binary is the same). |
| `a957c5cc8` | The 7.2.8 block layer decides plug flush by the size of the oldest request (6.6.8 uses the most recent request), so up to 32 large writes could pile up in the plug behind a small first request. dflush holds the plug up to 64 MiB. | Flushes the plug after a DATA or NODE bio of 128 KiB or more. |
| `f62932776` | A counter that every core updates on each allocation sat on the same 64-byte cache line as read-mostly fields (false sharing). | Separated them with `____cacheline_aligned_in_smp` and moved some fields to the end of the struct (see "Fix 2" above and the issue #11 section below). |
| `ddf32a9ad` | Random writes to blocks written for the first time piled up 29–42 million extent nodes, and the direct reclaim of 128 writers stalled a single `write()` for up to 34.3 seconds. | Checks upstream's per-inode read-extent limit (10,240) when a new mapping is inserted too (see "Fix 3" above). |

## Results

### 1.4× over the original: what was measured and how

The headline number of this project is that random-write throughput for the paper's fio workload on the 128-core server is **1.40× the original**. It comes from the team's measurement on November 29 (`env-guide/perf-1129-final`), and the record states what was compared with what under which conditions.

| Item | Content |
|---|---|
| "Original" | The original module of `syslab-CAU/DeLFS`, run on the 6.6.8-delfs kernel |
| "Ported version" | The module of the combined branch `perf/final-candidate`, run on the 7.2.8-delfs kernel. The measured build (local commit `6545cb28b`) has the same code as the pushed branch, and the record says only one commit message was tidied up. |
| Machine | 2× AMD EPYC 7713 (128 cores, SMT off), Samsung 990 PRO 4 TB. `nvme format` → mkfs → mount before every run. The module build has CALCLOCK off. |
| Workload | `script/fio/rand-write.fio` from the paper's repository. 4 KiB buffered (`direct=0`) random writes, 128 jobs, 2,200 MiB per job (275 GiB in total) |
| Repetitions | 2 runs of the original (median), 1 run of the ported version. The record says the second run of the ported version could not be done. |

| Metric | Original run 1 | Original run 2 | Original median | Ported (1 run) | Ported/original |
|---|---:|---:|---:|---:|---:|
| fio write throughput (MiB/s) | 4,592 | 4,772 | 4,682 | 6,555 | **1.40** |
| Throughput until everything reached the disk by the final `sync` (MiB/s) | 3,492 | 3,581 | 3,536 | 5,272 | 1.49 |
| `write()` p99 latency (µs) | 41 | 40 | 40.5 | 16 | 0.40 |
| Final `sync` time (s) | 19.3 | 19.6 | 19.45 | 10.5 | 0.54 |
| fio run time (s) | 61.3 | 59.0 | 60.2 | 43.0 | 0.71 |
| Kernel CPU usage (%, `sys_pct` in the record) | 81 | 77 | 79 | 12 | |

![Bar chart for DeLFS on the 128-core server, SSD, fio random write under the paper's conditions: the original 6.6.8's write throughput of 4,682 MiB/s and 3,536 MiB/s through the final sync rise to 6,555 MiB/s and 5,272 MiB/s in the team's final build](/figures/delfs-linux-7-2-8-port/final-1-4x-en.svg)
*Figure 2. The two throughput rows of the table above. Bars are the median of the original's 2 runs, the white lines are the original's individual runs, and the final build is 1 run. Values were taken from the raw rows of `results.tsv` (`fin-o-ssd-paper1`, `2`, and `fin-p1-ssd-paper1`).*

Values in the same direction appear in other records too.

- **Same-day comparison under the paper's conditions (`perf-1129-paper`)**: fio 128-thread writes were 4.50 GB/s for the original and 6.42 GB/s for the ported version, 1.43×. This row is one run each with the server's write cache limited to `vm.dirty_bytes` of 18 GiB (background 9 GiB), a setting the paper does not have. Without the limit it was 4.91 → 6.90 GB/s (1.41×, median of 2 runs), p99 40 → 16 µs.
- **My 16 vCPU VM paired comparison**: in the November 26 re-measurement, Filebench fileserver throughput was 1.409× of the original (interval 1.357–1.526, 6 pairs, ON). The workload and environment differ from the server measurement, so it must not be read as the same 1.4×.

#### What produced this difference

The combined build contains 35 commits after main: 12 are mine (7 performance-fix code commits, 1 comparison harness, 3 measurement-record documents, 1 README) and 23 are teammates'. The 1.4× is the value of this combined build as a whole, and there are no SSD values measured per commit. Per-commit A/B exists on the RAM disk, done by teammates.

| Build | SSD paper-condition fio write (MiB/s) | Source and conditions |
|---|---:|---|
| Original 6.6.8 | 4,527–4,881 | The team's measurements of November 26–27 (different kernel and boot, so for reference) |
| Ported, before the cache-line separation | 3,488 (median of 7 runs) | Issue #11. The issue labels it "TA profile", and I could not confirm that it is the same setting as the paper's job. |
| Ported, after the cache-line separation | 4,892 (median of 16 runs) | Issue #11 (×1.40) |
| Ported baseline build `lab2a` (including my fixes) | 4,862 (4,668 / 5,057) | November 28, `perf-1128-percpu` |
| + teammates' per-core counters and locks, dflush fixes (end of `perf/b-next`) | 6,077 (5,841 / 6,313) | Same record, alternating 2 runs in one boot. Kernel CPU 37–41% → 13%, p99 34–38 → 14–16 µs |
| Combined `perf/final-candidate` | 6,555 (1 run) | November 29 (the original was 4,682 on the same day) |

- **What my fixes did**: the biggest is the cache-line separation (`f62932776`). A counter that every core modifies on each block allocation sat on the same 64-byte cache line as read-mostly fields (false sharing), so the more cores there were, the more time went into taking that line from each other. According to issue #11, this fix took the ported version's SSD throughput from 3,488 → 4,892 MiB/s (1.40×) and a pre-filled RAM disk at 128 jobs × 600M from 4,598 → 9,499 MiB/s (2.07×), and the team's record (`perf-1128-percpu`) also cites the same fix as "server fio 2.05×". Beyond that, `824fb3941` and `75ad10af0`, which removed waste on the single-writer-thread path (single thread 0.806× → 0.949× in the VM paired comparison), were 2,533 → 3,197 MiB/s on the server SSD (the two commits are in the same build, so they cannot be separated), and the extent limit `ddf32a9ad` took the median throughput on a same-day comparison from 4,630 → 5,127 MiB/s (+11%) while cutting the longest `write()` from 34 s to 3 s (both in "From 0.53× to 1.40×" above). `c070d9b59`, `636a37d12`, and `a957c5cc8` mainly target latency differences in YCSB and fileserver, so I did not measure how much they contributed to this fio value.
- **Teammates' share**: a patch that splits 7 global counters and 3 read locks that all cores modified together into per-core ones, a patch that does not take the global lock for an inode that is already dirty, a fix that makes dflush flush its own file first, parallel sync, and so on. On RAM-disk fio, the baseline build with my fixes (9,836 MiB/s) became 1.66× with the per-core patches (patches 1–5), 2.26× when the dflush cache is combined, and 3.08× (30,278 MiB/s) with everything. On the SSD the device is the limit, so the same build reached only 1.25× of the baseline.
- **Why it must not be read as one line**: the values in the table above differ in date, boot, and build, and are 1–2 runs. Still, looking only at the records, the most natural reading is that the ported version, after the cache-line separation and the single-thread fixes, reached a level similar to the original (4,527–4,881 MiB/s) on the SSD (4,862–4,892 MiB/s), and that the teammates' per-core patches, parallel sync, and others stacked on top to give 1.4×. That is my interpretation of the records and was not confirmed by a decomposition measurement.

#### Cautions when reading this 1.4×

- **It is not a formal verdict.** It is 2 runs of the original against 1 run of the ported version, and the team's rule requires at least 6 pairs. The team's record also says it is "for finding places that are clearly slow."
- **The kernels differ (6.6.8 versus 7.2.8).** Stock F2FS under the same conditions was actually lower on 7.2.8 (128-thread writes, limited-cache condition, 1.10 → 0.82 GB/s). That does not fit the explanation that it went up because of the 7.2.8 kernel, but I did not separate the share of the kernel difference.
- **It is the value of one write-heavy workload.** In the same combined build on the same day, YCSB B was 0.20× of the original (0.75× in the paper-condition measurement), and the longest `write()` with 64 threads on a shared file was 20 seconds (original 0.2–0.3 seconds). Even in the SSD paper fio the longest `write()` was 3.2 s for the ported version and 1.8 s for the original. The sections below cover these items.
- **The measurements are the records up to November 29.** The team repository has no later measurements.

### Paired comparison on a 16 vCPU VM (my measurements)

The conditions were a 16 vCPU KVM guest, a new 20 GiB virtual disk for every pair, and 6 pairs alternating the original and the ported version. The values are the median ratio of ported version to original and its 95% interval. I could not confirm that the host was dedicated, so I did not give an official pass verdict. ON and OFF are the builds with calclock instrumentation on and off. These are the results for 4 KiB buffered random writes (1 GiB in total) in the first comparison (recorded November 25, a qcow2 disk going through the host page cache, no vCPU pinning), after applying two fixes (`824fb3941`, `75ad10af0`).

| Instrumentation | Write threads | Throughput original → ported (MiB/s) | Throughput ratio | p99 ratio |
|---|---:|---|---|---|
| ON | 1 | 837.6 → 795.0 | 0.949 (0.902–0.966) | 1.097 (0.834–1.326) |
| ON | 16 | 1,391.3 → 1,336.9 | 0.952 (0.887–0.999) | 0.610 (0.417–0.696) |
| OFF | 1 | 1,284.9 → 1,232.3 | 0.963 (0.882–1.018) | 1.025 |
| OFF | 16 | 2,962.5 → 3,453.9 | 1.135 (0.991–1.287) | 0.156 |

Before the fixes, the single-write-thread (ON) throughput of the ported version was 0.806× of the original; with only the first fix it was 0.869×, and with both fixes it was 0.949×. In the same comparison, the other workloads were as follows.

- Filebench fileserver (2 pairs): throughput was 1.00–1.01×, but p99 of `deletefile1` was 2.46× and 2.14×. I traced the cause to waiting on the checkpoint preflush (the median from issue to complete was 154.5 ms for the original and 433.5 ms for the ported version).
- YCSB B (4 clients, 75,000 records, 128,000 operations, ON, 6 pairs): throughput was 0.911 (0.853–0.979), and UPDATE p99 was 2.392 (1.616–3.427), above 1.10 in all 6 pairs. The cause was traced to RocksDB WAL writes waiting on EOF folio writeback, which led to `c070d9b59`.

After applying five fixes (the above plus `c070d9b59`, `636a37d12`, and `a957c5cc8`), I measured again on November 26. The disk image was changed to raw NVMe-backed direct I/O and the vCPU threads were pinned 1:1 to host P-cores, so the numbers cannot be compared directly with the earlier measurement; host exclusivity was still not guaranteed, and there is no official verdict. These are the results of 6 pairs.

| Workload | Throughput ratio (ON) | Throughput ratio (OFF) | p99 ratio (ON) |
|---|---|---|---|
| fio randwrite, 1 write thread | 0.991 (0.978–1.001) | 0.999 (0.972–1.008) | 1.130 (1.061–2.181) |
| fio randwrite, 16 write threads | 1.027 (0.951–1.079) | 1.261 (0.596–1.572) | 0.843 (0.540–1.027) |
| YCSB B, 4 clients | 1.095 (1.041–1.102) | 1.096 | UPDATE 0.962 (0.840–1.011), READ 0.944 (0.881–1.136) |
| Filebench fileserver | 1.409 (1.357–1.526) | 1.201 | `deletefile1` 0.545 (0.510–0.604), `readfile1` 1.240 (1.222–1.284) |

The places that fell outside the criteria (throughput at least 0.95, p99 at most 1.10) at that time are as follows.

- **p99 with 1 write thread (1.130)**: it was slower only in the tail (p97 2,040 → 2,480 ns). The LRU batch size being 15 in 6.6.8 and 31 in 7.2.8 is a suspect, but I did not rebuild to check. Under the same conditions, stock F2FS going from 6.6.8 to 7.2.8 also had throughput 0.793 (0.721–0.853) and p99 2.93× (2.28–4.35).
- **fileserver `readfile1` p99 (1.240)**: the ported version's throughput is 1.4×, so the load differs. In 6 diagnostic pairs where the load was held to the same rate (about 19,400 ops/s), `readfile1` p99 was 0.908 and `deletefile1` was 0.263, but these are not official measurements.
- **YCSB U, 16 clients (guest memory 4 GiB)**: throughput 0.898 (0.836–1.141). At 12 GiB it was 1.114, and stock F2FS was 0.984; I could not isolate the cause.
- **videoserver and webserver**: with a 4 GiB guest they were low at 0.382 and 0.955 (1 pair), but stock F2FS going from 6.6.8 to 7.2.8 was also 0.353 and 0.975 (2 pairs), and with a 12 GiB guest the ported version/original was 1.003 and 1.013 (2 pairs each). The record attributes this to the kernel version (the two kernels differ in direct reclaim behavior and in the default read-ahead of the virtio disk).

In a broader sweep over more conditions (1 pair), 114 of 163 operations were within the criteria and 49 were outside (26 for videoserver and webserver, 11 for fio, 7 for YCSB, 3 for OLTP, 2 for fileserver). When I re-measured 18 of these conditions with 6 pairs, 11 of 28 operations were within the criteria, 14 could not be decided because the interval straddled the threshold, and 3 were fully outside (p99 1.163 for fio `75-write` with 1 write thread, p99 1.134 for fio `table6-90` with 1 write thread, and UPDATE p99 1.170 for YCSB U with 4 clients). I did not run a formal 6-pair verification over all 85 conditions.

### 128-core server: the team's comparison measurements (November 29)

The team compared the original module (6.6.8 kernel) with the module of the combined branch `perf/final-candidate` (7.2.8 kernel) on a 128-core server (AMD EPYC 7713 × 2, SMT off). The combined build is main's integration result with the performance fixes above and teammates' patches (per-core counters and locks, parallel sync, skipping empty bios, a dflush loop break, the GC `target_only`/`submitted` port, an fsync node folio hash, `WQ_PERCPU`, and so on) added on top, so it is not a measurement of main itself. The devices were a Samsung 990 PRO 4 TB (NVMe format → mkfs → mount on every run) and a pre-filled 100 GiB `brd` RAM disk, and CALCLOCK was off. The original was measured twice (median) and the combined build only once, which falls short of the 6 pairs that the team's rules require, so the team's record also says this is not a formal verdict. Where two values are shown, they are the original's two runs.

The items that came out better than or equal to the original (a subset) are as follows.

| Item | Original | Combined | Combined/original |
|---|---:|---:|---:|
| SSD, fio random write under paper conditions (MiB/s, p99) | 4,682 (40.5 µs) | 6,555 (16 µs) | 1.40 |
| SSD 1 thread / 16 threads (MiB/s) | 724 / 2,746 | 757 / 6,920 | 1.04 / 2.52 |
| RAM disk 128 jobs 4K random write (MiB/s) | 5,532 | 29,953 | 5.41 |
| Filebench fileserver (ops/s) | 61,636 | 190,580 | 3.09 |
| Filebench oltp (ops/s) | 154,246 | 231,662 | 1.50 |
| Filebench varmail (ops/s) | 157,716 | 160,253 | 1.02 |
| Filebench webserver (ops/s) | 222,559 | 213,595 | 0.96 |
| YCSB A (ops/s, original: 1 normal run) | 4,247 | 5,617 | 1.32 |

The large margin on the RAM disk (5.41× for 128-job writes) should not be read as the share of my fixes. In the team's November 28 record (`perf-1128-percpu`), the baseline build that included my fixes (`4b54aa1d6`) gave 9,836 MiB/s on the same server in the same test, and the original that the record cites (the team's November 27 measurement) was about 5,450 MiB/s. The build that combined all of a teammate's per-core counter and lock patches and the dflush fix gave 30,278 MiB/s (2 runs). This 3× is a RAM-disk number; on the SSD (paper conditions) in the same record it was 1.25× over the baseline build (4,862 → 6,077 MiB/s).

The items that fell short of the criteria (throughput at least 0.95, p99 and latency at most 1.10) are as follows.

| Item | Original | Combined | Combined/original | Note |
|---|---:|---:|---:|---|
| **YCSB B (ops/s)** | 51,684 / 43,989 | 9,491 | **0.20** | Explained below |
| **Shared file, 64 threads, longest `write()`** | 0.2–0.3 s | **20 s** | Throughput 0.94 | There is a suspect commit, but it has not been confirmed |
| YCSB U (ops/s) | 3,157 / 2,987 | 2,723 | 0.89 | UPDATE p99 1.28× |
| YCSB F (ops/s, 1 normal run) | 6,008 | 5,633 | 0.94 | UPDATE p99 1.16× |
| videoserver (ops/s) | 388,111 / 400,324 | 353,740 | 0.90 | Read-heavy |
| RAM 128 jobs p99 | 41 µs | 144 µs | 3.5 | On the SSD the combined build is lower |
| RAM sequential write p99 | 39.5 µs | 54 µs | 1.37 | |
| fileserver read / delete mean latency | 0.6 / 1.2 ms | 1.2 / 3.0 ms | 2.0 / 2.5 | The load differs because the combined build's throughput is 3× |

The biggest problem is **YCSB B**. The setup is 1,000,000 records (10 fields × 4 KiB), 640,000 operations, 95% reads and 5% updates, 128 threads, and a uniform distribution, with a device utilization of about 41%. The original's two runs were 51,684 and 43,989 ops/s (12.4 s and 14.5 s), and the combined build was 9,491 ops/s (67.4 s). READ p99 was similar, 3.7 ms and 4.6 ms versus 4.6 ms, but the UPDATE mean was 6.0 ms and 5.0 ms versus 212 ms, and p99 was 17.6 ms and 16.4 ms versus 925 ms. The combined build's throughput per 10-second interval dropped as 34,623 → 6,810 → 4,818 → 4,264 → 3,126 → 3,282 → 9,503 ops/s (the last interval is 7 seconds), and after 15 seconds, on average 8.7 of the 128 CPUs were busy. I have not confirmed the cause. I could not tell whether it is a write stall in RocksDB itself or waiting in the file system, and the RocksDB LOG was not saved. The YCSB B of the default 7.2.8 module recorded in issue #13 on November 28 was about 27,000 ops/s, but the date and the module differ, so it is not a direct comparison. Issue #15 (open) proposes measuring the original and the combined build in alternation for at least 6 pairs, saving the RocksDB LOG and an off-CPU profile, bisecting the `perf/b-next` builds, and using stock F2FS as a control.

The second is that **with 64 threads writing one shared file, a single `write()` took up to 20 seconds** (0.2–0.3 seconds in the original, with throughput at 0.94×). The team suspects `9fbdd54ae` (“write back its own file first”; 원문: “자기 파일 먼저 writeback”) but has not confirmed it. The conclusion of the team's record is: “Many items are faster than or equal to the original, but not every item has reached the original's level, and there is not yet a performance regression whose cause has been confirmed” (원문: “원본보다 빠르거나 같은 항목이 많지만 모든 항목이 원본 수준에 도달하지는 않았고, 원인을 확인한 성능 저하 항목은 아직 없다”). Also, in 2 runs of the original's YCSB A and F, `No space left on device` occurred, and those runs were excluded from the table above. The team's record summarizes that this error, which appears even though the disk was about half empty, also appears in the original, so it is not something newly introduced by the port (it occurred at 51% and 43% utilization).

On the same day the team also ran measurements matched to the paper's experimental conditions (`perf-1129-paper`). The CPU is the same as in the paper, but the RAM (251 GB versus 96 GB) and the SSD (Samsung 990 PRO 4 TB versus FireCuda 530 2 TB) differ, most items were measured once, and the paper's values are what the team read off the figures. Ported version/original was 1.43× for fio random write with 128 threads (4.50 → 6.42 GB/s, with the write-cache limit capped at 18 GiB via `vm.dirty_bytes`, a setting that is not in the paper), 2.30× for Filebench fileserver, 1.04× for varmail, and 0.96× for videoserver (for reference only, since the settings differ from the paper). For YCSB with 128 threads it was 1.07× for A, 1.18× for U, 0.90× for F, and **0.75× for B** (205.5k → 154.3k ops/s). The original module's fio 128-thread result of 4.50 GB/s was close to the 4.55 GB/s read off the paper's figure, but the paper's result that DeLFS came out about 1.8–2.2× higher than F2FS on YCSB A, F, and U was not reproduced even with the original module (original/F2FS 0.84–1.26×). A, B, and U ran for only 6–13 seconds, so the variation is large.

### Per-patch A/B measurements and remaining bottlenecks (issues #12, #13)

Issue #12 (closed) is a record of alternately measuring the default 7.2.8 module and "default + one patch" on the server, and #13 (open) is a record that profiled the default module and listed the remaining bottlenecks. Neither is a comparison with the original 6.6.8. The verdict rule of #12 is the same as in the harness above, and no verdict is given when there are fewer than 6 valid pairs.

- The GC `target_only`/`submitted` port patch (SSD, 6 pairs): stage F, without GC, passed at 0.988 (0.965–1.012). Stage G, with GC pressure applied, had 0 valid pairs, because `sync` took 234–256 seconds during measurement and hung-task warnings appeared, which hit the measurement rules. The unofficial value computed without the rules is 0.959 (0.927–1.008), and the issue treats the roughly 4% slowdown from the patch as a real difference and lists the code that submits a merged bio early on every GC write as a candidate cause (presumed).
- P03, which skips submitting empty bios: on RAM-disk fsync random writes (32 jobs, 4 KiB, fsync after every write, 20 seconds) it passed at 1.804× (1.675–2.220, 18 pairs) and became a candidate for adoption. The issue presumes that on the SSD the gain would be much smaller because every fsync comes with a device flush.
- The fsync-related patch bundle: it was 0.828 (0.535–1.026), so no verdict was reached and adoption was not recommended. The allocation-path bundle had no FAIL, and adoption was recommended.
- #13: it says that in 8 of the 9 workloads DeLFS's own CPU time is small, and that what determines throughput is outside DeLFS (the LRU lock, the directory lock, memory copy, the flusher) or outside the CPU (sleeping). The profile was taken once per workload on the RAM disk and captured only CPU time, not lock waits or off-CPU time.

### Applying the cache-line separation fix to the original 6.6.8 (issue #11)

I opened issue #11. It starts from the fact that the fix that raised throughput the most in the ported version was the cache-line separation (`f62932776`), and says that to compare the ported version with the original under the same conditions, this fix should also be put into the original. The ported-version numbers the issue cites (before → after) are, on the 128-core server on an SSD right after formatting (the issue's “TA profile”; 원문: “조교 프로필”, median), 3,488 MiB/s (7 runs) → 4,892 MiB/s (16 runs), and on a pre-filled RAM disk with 128 jobs × 600M, 4,598 → 9,499 MiB/s. It also says that in the original's RAM-disk profile, functions of the same allocation path are at the top (`f3fs_allocate_data_block` 15%, `has_not_enough_free_secs` 10%, `update_sit_entry` 9%, `locate_dirty_segment` 4%).

The change to the original (`DeLFS/module_DeLFS`) only reorders and realigns struct fields; it does not change code, the disk format, or locks. The targets are `f3fs_sb_info`, `f3fs_sm_info`, `sit_info`, `free_segmap_info`, and `dirty_seglist_info`. One difference from the ported version is that 6.6.8 has no `max_read_extent_count`, so the next cache line starts at `hot_data_age_threshold`. What was checked is as follows.

| Struct | pahole size (before → after, bytes) |
|---|---|
| `f3fs_sm_info` | 176 → 256 |
| `sit_info` | 168 → 256 |
| `free_segmap_info` | 32 → 128 |
| `dirty_seglist_info` | 64 → 128 |
| `f3fs_sb_info` | 3,648 → 3,840 |

- Both the original and the modified version built in the 6.6.8 VM environment with the same number of warnings. The issue states that all five structs are allocated with `kzalloc(sizeof(...))` and that alignment is guaranteed because each size is a power of two or falls within kmalloc-4096; the allocation size class of `f3fs_sb_info` does not change.
- On a 16-core KVM guest (the 6.6.8 parity kernel), the basic fio, Filebench, and YCSB runs passed and all four recovery tests were verified. After a randwrite of 16 write threads × 160M, then umount and mount, the sha256 of the 16 files was the same as the original's.
- The 16-write-thread, 20-second randwrite measured alternately 4 times each gave 455, 464, 455, 460 MiB/s for the original and 459, 460, 458, 462 MiB/s for the modified version (mean ratio 1.003). Because the VM disk is the limit, this only confirms that it did not get slower; it is not a value that shows an effect.

Measuring the effect of this fix on the original on the 128-core server has not been done yet. The issue contains only a plan: reboot the server once into the 6.6.8 kernel, run a RAM-disk smoke test and a crc32c check, then measure 128 jobs × 600M alternately 3 times on a 100 GiB RAM disk and look at the profile (the issue has no comments). So how much this fix raises throughput in the original, in other words how much of the ported version's improvement is explained by this fix, has not been measured. The modification applied to the original tree is itself not on any branch of the team repository either, so the record in the issue body is the only evidence.

## Limitations and what remains

- **Performance equivalence has not been shown, and the 1.4× is not a formal verdict.** The 128-core combined-build measurement is 2 runs of the original and 1 run of the combined build, and no formal 6-pair verdict was made. Only some conditions were re-measured with 6 pairs on the 16 vCPU VM, and a formal verification of all 85 conditions was not done. I also could not confirm whether the host was dedicated.
- **Items that fall short of the criteria remain.** They are YCSB B on the server (0.20×, and 0.75× under the paper's conditions), the `write()` of up to 20 seconds with 64 threads on a shared file, YCSB U and F, and some p99 latencies. The team's record says no item has had its cause confirmed yet, and issues #15 (YCSB B), #13 (remaining bottlenecks), and #10 (candidate causes) are open.
- **Kernel version differences are mixed in.** Even stock F2FS changes from 6.6.8 to 7.2.8, with RAM-disk 128-job writes going 980 → 819 MiB/s and sequential reads 19,542 → 6,197 MiB/s, and the preemption settings also differ (`PREEMPT_VOLUNTARY` versus `PREEMPT_LAZY`). So I cannot say that the difference between the ported version and the original is only because of the port, nor that it is only thanks to the port.
- **The performance work is not on main.** Main is the integration result of PR #9, and the performance fixes, the GC `target_only`/`submitted` port, and the measurement documents are on `perf/*` branches without PRs. The measured combined build (`perf/final-candidate`) is 35 commits ahead of main.
- **The combined build's lock-structure changes are recorded as needing more team review.** The team's November 28 record says that the patch that changed to per-core `cp_rwsem`, `node_change`, and `curseg_lock`, and the patch that reads state without locks, must be reviewed by someone else. The kernel used for the tests had lockdep off, and the 128-core data verification and the test of suddenly powering off the VM passed.
- **The scope of recovery verification is narrow.** My four recovery tests kill the guest in a VM, and a teammate's `crash-check.sh` (which suddenly powers off the VM while running fsync writes, fio, and `sync`, then mounts again and checks the files whose fsync had completed) is also a VM test. Neither is a power-cut test on a physical device. The November 28 document for the per-core patch bundle says it could not run the four recovery tests, and the November 29 document for the 128-core combined-build measurement also listed the recovery tests under “what could not be done” (원문: “하지 못한 것”).
- **Module restrictions remain.** It cannot be loaded together with `f2fs.ko` (the sysfs, proc, debugfs, and slab names are still `f2fs`, so insmod returns EBUSY; PR #3). It assumes the CPU set is fixed at mount time, so a NULL dereference can occur if a CPU comes online after mount, and PR #3 did not fix this but left it as a common limitation. PR #2 states that it assumes online CPU numbers are contiguous from 0. `mkfs.delfs` builds the image with the core count of the machine it runs on and rejects the mount if the core count differs.
- **Four defects found by the team in the default 7.2.8 module are open.** They are summarized in the table below.
- **The calclock name match is partial.** The number of `ktput` calls with the same names is 199 places in the original versus 134 in the ported version, so measurements with the same name are not guaranteed to measure the same range.
- **The effect of the cache-line fix on the original has not been measured.** The server measurement in issue #11 (open) is only a plan.

Issue #12 (section 4) lists four defects found during the server measurements separately, and states that they are not problems created by the performance patches and also appear in the default module without patches. “Presumed” follows the issue's notation (원문: “추정”).

| Defect | What the team recorded | Scope of what was checked |
|---|---|---|
| GC ioctl | `f2fs_ioc_gc`, `__f2fs_ioc_gc_range`, and `f2fs_ioc_flush_device` return while still holding `gc_lock`, without calling `f2fs_gc()`. The issue presumes that later GC, trim, and checkpoint switching can stall. | Only the code was read, and no server run called these ioctls. In the original 6.6.8 the GC call is also commented out in the same three functions, so 7.2.8 carries over that shape, and PR #4 also listed this as a bug of the original. |
| Stall instead of ENOSPC | The number of open logs is CPU count × 6 (96 for 16 vCPUs), but on a 4 GiB volume mkfs leaves 6 sections of slack, so when free sections run out, the file system stalls instead of returning ENOSPC, and writes and fsync get EIO. After remount, some of the fsynced data (about 39 blocks, presumed) was gone. | Observed once on a 4 GiB, 16 vCPU guest, and no reproduction run was done. That the original has the same structure was written from reading the code only, and the same load was not run on stock 7.2.8 or 6.6.8. All server runs had 0 ENOSPC, and I do not know whether the earlier ENOSPC ending of the server's YCSB update-only run has the same cause. |
| `sync` delay | Under GC pressure (fill a 100 GiB volume to 85%, then 32 GiB of 4 KiB random overwrites), all 14 runs of the server's G stage took 234–256 seconds for `sync`, and logs (including hung-task warnings) recorded waiting more than 120 seconds for writeback. There was no file system stall. | The default module and the GC-patched module behaved the same, and the data check (2 runs) passed. Without values for 6.6.8 and stock f2fs, I do not know whether this duration is in the normal range. This is why the G stage had 0 valid A/B pairs. |
| `fsck.delfs` | It reports "Invalid CP CRC" on a freshly mkfs'd device. DeLFS's mkfs writes the checkpoint as 4 blocks (16 KiB), but fsck reads only 1 block. | Checked in the guest and in the tool code, and the issue judges it to be a problem of the tool, not the file system. The 7.2.8 module reads all 4 blocks, so mounting is normal. At the moment a DeLFS volume cannot be checked with fsck, so the fsck check in the common tests was turned off. |

## Reference links

- Paper: [DeLFS: A Decentralized Log-Structured File System for Manycores (OSDI '26, USENIX presentation page)](https://www.usenix.org/conference/osdi26/presentation/ahn)
- F2FS paper (the basis of DeLFS): [F2FS: A New File System for Flash Storage (FAST '15, USENIX presentation page)](https://www.usenix.org/conference/fast15/technical-sessions/presentation/lee)
- Upstream commit (read extent count limit): [`009a8241a8e5` f2fs: add a sysfs node to limit max read extent count per-inode](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/commit/?id=009a8241a8e5)
- Original implementation: [`syslab-CAU/DeLFS`](https://github.com/syslab-CAU/DeLFS)
- Team repository (fork of the original): [GitHub repository](https://github.com/hanbin5/DeLFS-with-yongseok)
- PRs (team repository): [#1 environment guide document](https://github.com/hanbin5/DeLFS-with-yongseok/pull/1), [#2 part A](https://github.com/hanbin5/DeLFS-with-yongseok/pull/2), [#3 part D](https://github.com/hanbin5/DeLFS-with-yongseok/pull/3), [#4 part B](https://github.com/hanbin5/DeLFS-with-yongseok/pull/4), [#5 part C](https://github.com/hanbin5/DeLFS-with-yongseok/pull/5), [#6 `io_list` registration-order fix](https://github.com/hanbin5/DeLFS-with-yongseok/pull/6), [#7 calclock](https://github.com/hanbin5/DeLFS-with-yongseok/pull/7), [#8 checkpoint.c fix](https://github.com/hanbin5/DeLFS-with-yongseok/pull/8), [#9 Linux 7.2.8 integration](https://github.com/hanbin5/DeLFS-with-yongseok/pull/9)
- Issues (team repository): [#10 candidate causes of the 7.2.8 slowdown](https://github.com/hanbin5/DeLFS-with-yongseok/issues/10), [#11 cache-line separation experiment on the original 6.6.8](https://github.com/hanbin5/DeLFS-with-yongseok/issues/11), [#12 per-patch A/B](https://github.com/hanbin5/DeLFS-with-yongseok/issues/12), [#13 remaining bottlenecks](https://github.com/hanbin5/DeLFS-with-yongseok/issues/13), [#15 YCSB B](https://github.com/hanbin5/DeLFS-with-yongseok/issues/15)
- Measurement records (`perf/final-candidate` branch): [128-core combined build versus original](https://github.com/hanbin5/DeLFS-with-yongseok/tree/perf/final-candidate/env-guide/perf-1129-final) (raw data for the 1.4×: [`results.tsv`](https://github.com/hanbin5/DeLFS-with-yongseok/blob/perf/final-candidate/env-guide/perf-1129-final/results.tsv), comparison table [`comparison-table.md`](https://github.com/hanbin5/DeLFS-with-yongseok/blob/perf/final-candidate/env-guide/perf-1129-final/comparison-table.md), fio job [`rand-write.fio`](https://github.com/hanbin5/DeLFS-with-yongseok/blob/perf/final-candidate/env-guide/perf-1129-final/jobs/rand-write.fio)), [measurements under the paper's conditions](https://github.com/hanbin5/DeLFS-with-yongseok/tree/perf/final-candidate/env-guide/perf-1129-paper), [record of the per-core counter and lock patches](https://github.com/hanbin5/DeLFS-with-yongseok/tree/perf/final-candidate/env-guide/perf-1128-percpu), [paired comparison on 16 vCPU VMs and harness guide (`env-guide/README.md`)](https://github.com/hanbin5/DeLFS-with-yongseok/blob/perf/final-candidate/env-guide/README.md)
- Code: [cache-line separation commit `f62932776`](https://github.com/hanbin5/DeLFS-with-yongseok/commit/f62932776259fad3410e15a16a8580c770f13ebd), [curseg check commit `824fb3941`](https://github.com/hanbin5/DeLFS-with-yongseok/commit/824fb3941), [extent limit commit `ddf32a9ad`](https://github.com/hanbin5/DeLFS-with-yongseok/commit/ddf32a9ad), [calclock directory (main)](https://github.com/hanbin5/DeLFS-with-yongseok/tree/main/DeLFS/module_DeLFS-7.2.8/calc)
- Presentation: the slides and animations of the course team-project presentation (2026-12-08) are the source of the videos and figures in this post; there is no public link.

