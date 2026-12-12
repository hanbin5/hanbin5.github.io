/**
 * Content of the CV / home page in both languages — the one place to edit
 * when a summary, an entry or a heading changes.
 *
 * Entries inside `research` and `projects` are ordered most recent first.
 * An entry with a `slug` gets a "read more" link to its full write-up,
 * content/repo-only/<slug>.md (Korean) and content/repo-only/en/<slug>.md
 * (English). Keep the two languages in step: same entries, same order.
 *
 * Note: the deploy workflow rejects bracketed Hangul only in src/pages,
 * src/components and src/layouts; this file is outside those folders.
 */
import type { Lang } from "./index";

export interface MediaImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
}

/** Real visuals only: figures from the project's own repository or the demo video. */
export type Media =
  | { kind: "images"; items: MediaImage[]; caption?: string }
  | {
      /** Short muted loop: plays while the entry is hovered / focused, resets on leave. */
      kind: "video";
      src: string;
      poster: string;
      alt: string;
      width: number;
      height: number;
      caption?: string;
    }
  | {
      kind: "youtube";
      /** YouTube video id; the iframe is created only on hover / tap. */
      id: string;
      poster: string;
      alt: string;
      width: number;
      height: number;
      caption?: string;
    };

export interface Entry {
  /** Slug of the full post. Omit for entries without a write-up. */
  slug?: string;
  title: string;
  /** Dates, affiliation, role. */
  meta?: string;
  metaLink?: { label: string; href: string };
  /** 2–3 sentence summary. */
  summary?: string;
  /** Key facts shown when the entry expands on hover / focus (2–3 short lines). */
  details?: string[];
  /** Photo or video shown next to the details. Leave out when there is no real visual. */
  media?: Media;
}

export interface Skill {
  name: string;
  description: string;
}

export interface AboutContent {
  portraitAlt: string;
  kicker: string;
  name: string;
  lede: string;
  /** Rows of the small description list under the lede. */
  meta: { label: string; value: string; href?: string }[];
  headings: {
    publications: string;
    research: string;
    projects: string;
    education: string;
    coursework: string;
    skills: string;
  };
  readMore: string;
  /** Hint beside "read more" on entries that open details on hover / focus. */
  detailsLabel: string;
  /** Accessible name of the section index on the left of the page. */
  sectionsLabel: string;
  /** Accessible name of the small thumbnail mosaic beside the intro. */
  showcaseLabel: string;
  /** Label of the play button on a video poster. */
  playVideo: string;
  publication: {
    figureAlt: string;
    figureCaption: string;
    venue: string;
    tldr: string;
    /** Key facts shown when the entry expands on hover / focus (2–3 short lines). */
    details: string[];
  };
  research: Entry[];
  projects: Entry[];
  education: Entry[];
  coursework: Entry[];
  skills: Skill[];
  /** Closing block with the ways to reach me. A leading "/" in `href` is localized. */
  contact: { heading: string; lead: string; items: { label: string; value: string; href: string }[] };
}

/**
 * Entries whose thumbnails form the small mosaic beside the intro (slugs, in
 * display order). Pick work with a striking real visual; the labels and
 * images come from the entries themselves.
 */
export const showcase = [
  "inner-king",
  "3d-machine-intelligence",
  "indory",
  "delfs-linux-7-2-8-port",
] as const;

/** Facts about the PhD-WM preprint that do not depend on the language. */
export const publication = {
  slug: "phd-wm",
  status: "Preprint",
  year: "2026",
  title: "PhD-WM: Patch-level phase-space Dynamics World Model",
  authors: ["Hanbin Oh", "Jaekyung Kim", "Guebeen Lee"],
  highlightedAuthor: "Hanbin Oh",
  figure: { src: "/figures/phd-wm/rollout-teaser.webp", width: 1400, height: 672 },
  links: [
    { label: "Paper", href: "https://github.com/jongmin-s-multicore/paper/blob/main/main.pdf" },
    { label: "Code", href: "https://github.com/jongmin-s-multicore/PhD-WM" },
    { label: "Project page", href: "https://jongmin-s-multicore.github.io/PhD-WM/" },
    { label: "Model", href: "https://huggingface.co/hanbin5/ptc-cloth" },
    { label: "Data", href: "https://huggingface.co/datasets/hanbin5/cloth-sim" },
  ],
} as const;

const ko: AboutContent = {
  portraitAlt: "Hanbin Oh",
  kicker: "Research portfolio",
  name: "Hanbin Oh",
  lede: "AI가 물리 법칙을 비롯해 세계가 작동하는 방식을 이해하도록 하는 데 관심이 있습니다.",
  meta: [
    { label: "Name", value: "오한빈 (Hanbin Oh)" },
    { label: "Affiliation", value: "중앙대학교 소프트웨어학부 학사과정 3학년" },
    { label: "Interests", value: "World models, Physical AI, Generative models" },
    { label: "Email", value: "hanbinftr55@cau.ac.kr", href: "mailto:hanbinftr55@cau.ac.kr" },
    { label: "GitHub", value: "github.com/hanbin5", href: "https://github.com/hanbin5" },
  ],
  headings: {
    publications: "Publications",
    research: "Research experience",
    projects: "Projects",
    education: "Education",
    coursework: "Self-directed coursework",
    skills: "Skills",
  },
  readMore: "자세히 보기 →",
  detailsLabel: "세부 내용",
  sectionsLabel: "페이지 목차",
  showcaseLabel: "대표 작업",
  playVideo: "데모 영상 재생",
  publication: {
    figureAlt:
      "물의 양이 많은 붓기 장면에서 시뮬레이션, DINO-WM, PhD-WM의 rollout 비교",
    figureCaption:
      "Pour Water(물의 양이 많은 설정): 시뮬레이션, DINO-WM, 제안 방법의 rollout. 시드 하나에서 " +
      "사후에 관찰한 것이며, 최종 물의 양은 뚜렷하게 다르지 않습니다.",
    venue:
      "중앙대학교 소프트웨어학부 · CSE 59358-01 3D Machine Intelligence 팀 프로젝트 " +
      "(2026년 2학기, Team 06)",
    tldr:
      "고정된 DINOv2 패치 특징을 물리적 상태로 보고, 각 패치에 시간 미분에서 얻은 동역학 latent를 " +
      "붙여 residual Transformer가 둘을 함께 전개합니다. 시뮬레이션에서 학습 분포 밖의 천 크기를 " +
      "유지하고 PushT 목표 도달 계획에서 DINO-WM보다 나은 결과를 보였습니다. 결과는 짧은 rollout과 " +
      "소수의 시드에 기반한 경험적 결과입니다.",
    details: [
      "방법: frozen DINOv2 ViT-S/14의 patch feature를 visual latent로 쓰고, 각 patch의 시간 변화(causal Savitzky–Golay 미분)에서 dynamics latent를 만들어 residual Transformer가 둘의 변화량을 함께 예측합니다.",
      "평가: ACWM-Phys의 Cloth Move·Pour Water, 직접 만든 PyFleX Push Sand의 OoD 평가와 PushT planning에서 DINO-WM과 비교했습니다. 모든 비교 모델이 같은 frozen DINOv2 encoder를 쓰고, 천 크기 표의 평균은 3개 seed 기준입니다.",
      "제 역할(보고서의 Author Contributions 기준): 문제 정의, predictor 한계 조사와 가설 수립, 핵심 구조로 이어진 물리 중심 실험, GPU 실험.",
    ],
  },
  research: [
    {
      slug: "3d-machine-intelligence",
      title: "3D Machine Intelligence — world model의 한계를 찾는 실험",
      meta: "3D Machine Intelligence @ CAU · 2026.10 – 2026.12 · 수업 팀 프로젝트(Team 06)",
      summary:
        "수업 팀 프로젝트에서 DINO-WM을 재현한 뒤, 카메라·천 크기·물질의 양·속도를 학습 범위 밖으로 " +
        "옮겨 가며 world model이 어디서 무너지는지 시험하고 그 기록을 정리했습니다. 공개 체크포인트의 " +
        "MPC 성공률은 논문과 0.02 이내로 맞았고(Rope는 재현 실패), 학습하지 않은 큰 천은 학습 때 본 " +
        "크기로 되돌아가 더 오래 학습해도 풀리지 않았습니다. 이 가설들이 위 Publications의 PhD-WM으로 이어졌습니다.",
      details: [
        "재현: 공개 체크포인트의 MPC 성공률은 PointMaze 1.00, PushT 0.92, Wall 0.94로 논문과 0.02 이내였고, Rope는 Chamfer distance 0.933(논문 0.41)로 재현하지 못했습니다.",
        "한계 탐색: 카메라가 움직이면 5-step 오차가 0.20에서 3.79(Rope)로 늘었고, 큰 천은 4,475픽셀이어야 하는데 1,836으로 그려졌으며 학습을 8배 늘려도 1,923이었습니다.",
        "AI의 예측이 익숙한 학습 조건으로 돌아가는 현상에 주목했습니다. 천의 크기와 물체의 속도를 바꾸는 실험으로 원인을 좁히고, 물리적 구조를 반영한 예측 방법을 연구했습니다.",
      ],
      media: {
        kind: "video",
        src: "/figures/3d-machine-intelligence/hover-cloth-ood-larger.mp4",
        poster: "/figures/3d-machine-intelligence/hover-cloth-ood-larger-poster.webp",
        alt: "ACWM-Phys Cloth Move에서 학습 때보다 큰 천을 던지는 장면. 왼쪽 Real에서는 천이 크게 펼쳐지는데 오른쪽 Model에서는 학습 때 본 작은 크기로 그려진다",
        width: 896,
        height: 448,
        caption:
          "학습 범위 밖의 큰 천(약 2.5배)을 던지는 ACWM-Phys Cloth Move 시뮬레이션입니다. 왼쪽이 실제, 오른쪽이 DINO-WM의 롤아웃입니다.",
      },
    },
    {
      slug: "u-are-me",
      title: "U-ARE-ME 재현 및 확장 연구",
      meta: "Spatial Intelligence Lab @ CAU · 2025.09 – 2026.02 · 학부연구생",
      summary:
        "단일 RGB 프레임과 Manhattan World 가정으로 카메라 회전·불확실성을 추정하는 연구를 " +
        "재현하고, 빠른 motion transition 구간의 불안정성과 흔들림-오차 관계를 분석했습니다. " +
        "Mixture of Manhattan World와 motion blur 기반 optical flow를 확장 방향으로 검토했습니다.",
      details: [
        "기반 연구: Uncertainty-Aware Rotation Estimation in Manhattan Environments (arXiv:2403.15583).",
        "제가 한 일: 공식 구현 재현, 불안정 구간 정의, 흔들림을 정량화하는 지표 설계.",
        "확장 방향(Mixture of Manhattan World, motion blur 기반 optical flow)은 설계 단계까지 진행했습니다.",
      ],
    },
  ],
  projects: [
    {
      slug: "inner-king",
      title: "Inner-king — 요리 영상으로 만든 주방에서 로봇 칼질 학습",
      meta: "캡스톤디자인(1) @ CAU · 2026년 2학기 · 3인 팀",
      summary:
        "사람이 요리하는 영상 한 편에서 시뮬레이션 주방을 복원하고, 칼이 지나간 자리만 갈라지는 " +
        "두부 자르기 시뮬레이터로 시연을 만들어 로봇 정책을 학습시키는 프로젝트입니다. 저는 " +
        "파이프라인 연결, 자르기 시뮬레이터, 시연 생성과 정책 학습·평가를 맡았습니다. 시뮬레이션에서 " +
        "한 번 썰기 정책은 처음 보는 배치 50판 중 45판에 성공했고, 깍둑썰기 ACT 정책은 학습한 " +
        "배경에서 40판 중 6–22판, 처음 보는 배경에서는 0/20이었습니다.",
      details: [
        "파이프라인: 요리 영상(313초) → 물체 인식·3D 모양·질량 추정 → 시뮬레이션 주방 → 두부만 MPM 입자 78,080개로 바꿔 칼날이 지나간 자리만 갈라지게 함 → 시연 생성 → ACT 정책 학습·평가.",
        "자르기 물리: 같은 두부를 내려 찍으면 평균 0.26 N으로도 한 덩어리로 남고, 밀어 썰면 약 1/4인 0.061 N으로 두 조각이 났습니다(시뮬레이션 측정값).",
        "한계: 모든 결과는 시뮬레이션이며 실물 로봇·음식으로는 평가하지 않았습니다. 같은 설정의 재학습이 22/40과 6/40으로 갈려, 학습 seed 하나의 결과로 정책을 판단할 수 없습니다.",
      ],
      media: {
        kind: "video",
        src: "/figures/inner-king/hover-dice-demo.mp4",
        poster: "/figures/inner-king/hover-dice-demo-poster.webp",
        alt: "복원한 주방에서 흰색 로봇 팔이 칼로 도마 위의 두부를 써는 시뮬레이션. 오른쪽에 카메라 두 대의 화면이 함께 보입니다",
        width: 800,
        height: 494,
        caption:
          "Franka 팔이 시뮬레이션 주방에서 두부를 깍둑썰기하는 시연(2배속)입니다. 정해 둔 칼질로 만든 시연이며, 학습한 정책의 결과가 아닙니다.",
      },
    },
    {
      slug: "iot-smartphone-floor-tracking",
      title: "IoT — 스마트폰 센서 기반 활동·층 인식",
      meta: "2026.11 – 현재",
      summary:
        "스마트폰 센서(가속도·자이로·자기장·기압)만으로 걷기·계단·엘리베이터와 현재 층을 추적하는 " +
        "2인 팀 과제입니다. 저는 iPhone 수집 앱과 웹 센서 서버를 만들고, 기압 때문에 늦던 엘리베이터 " +
        "판단을 출발·정지 때의 수직 가속도 모양을 보는 검출기로 앞당겼습니다. 같은 녹화에서 출발을 " +
        "알아채는 시간의 중앙값은 2.9초에서 1.8초, 도착은 3.5초에서 0.4초가 됐습니다.",
      details: [
        "iPhone 센서 수집 앱과 웹 센서 서버를 만들었고, 앱은 서버 없이도 녹화합니다(local-first).",
        "엘리베이터 검출기: 출발하면 수직 가속도가 한쪽으로 2.4–3.5초 이어지는 모양을 CUSUM(누적합)으로 찾습니다. 출발 2.9 → 1.8초(20회), 도착 3.5 → 0.4초(18회, 중앙값).",
        "한계: 기준값을 정한 같은 녹화로 쟀고 정답 시각도 같은 가속도계로 정했습니다. 엘리베이터가 나오는 라벨 녹화는 3개(5회)뿐이라 정확도 87.6 → 88.4%는 일반화할 수 없습니다.",
      ],
      media: {
        kind: "images",
        items: [
          {
            src: "/figures/iot-smartphone-floor-tracking/ride-acceleration.webp",
            alt: "엘리베이터 이동의 수직 가속도를 출발 순간과 도착 순간에 맞춰 겹친 두 그래프. 출발하면 약 0.5 m/s²로 2–3초 한쪽으로 가속하고, 도착하기 전에는 반대쪽으로 가속합니다",
            width: 1440,
            height: 592,
          },
        ],
        caption: "녹화 62개에서 찾은 엘리베이터 이동의 수직 가속도를 출발(20번)·도착(19번) 순간에 맞춰 겹친 그림입니다. 굵은 선은 중앙값입니다.",
      },
    },
    {
      slug: "relight-webcam-id-photo",
      title: "relight — 웹캠 증명사진 앱의 배경 분리",
      meta: "2026.11 – 2026.12",
      summary:
        "웹캠 영상을 이력서·증명사진으로 바꾸는 4인 팀 데스크톱 앱입니다. 저는 첫 end-to-end " +
        "프로토타입과 배경 분리(Module B)를 구현했고, 자동 trimap을 사전학습 FBA matting에 넣는 " +
        "모드와 MODNet 비교 경로를 추가했습니다. FBA 경로는 오프스크린 측정에서 3.66 fps로 " +
        "실시간 기준(24 fps)에 못 미쳤고, 정확도는 주장하지 않습니다.",
      details: [
        "얼굴 mesh로 조명을 보정하고 배경을 교체하며, 셔터 전에 일곱 가지 규칙을 검사하는 4인 팀 앱입니다.",
        "제가 구현한 부분은 첫 end-to-end 프로토타입과 배경 분리(Module B)입니다.",
        "FBA 경로는 프레임당 273.1 ms(3.66 fps)로 실시간 기준 24 fps에 못 미쳤습니다.",
      ],
      media: {
        kind: "images",
        items: [
          {
            src: "/figures/relight-webcam-id-photo/shot5-before.webp",
            alt: "제 웹캠 사진 shot5의 얼굴 부분. 카키색 재킷을 입었고 왼쪽 뺨이 오른쪽보다 어둡다",
            width: 640,
            height: 640,
            caption: "입력 (shot5)",
          },
          {
            src: "/figures/relight-webcam-id-photo/shot5-relit.webp",
            alt: "같은 사진에 relight의 조명 보정을 적용한 결과. 왼쪽 뺨이 밝아져 양쪽 밝기가 비슷해졌다",
            width: 640,
            height: 640,
            caption: "조명 보정 (R_LR 1.24 → 1.00)",
          },
        ],
        caption:
          "이 프로젝트의 tools/process_image.py(main 7c55946, strength 1.0, 원래 벽 유지)를 제가 직접 실행한 결과입니다. 같은 영역을 잘라 나란히 놓은 것 외에는 보정하지 않았습니다.",
      },
    },
    {
      slug: "delfs-linux-7-2-8-port",
      title: "DeLFS — Linux 7.2.8 포팅",
      meta: "2026.10 – 2026.11",
      summary:
        "코어 수가 많은 서버용 로그 구조 파일시스템 DeLFS를 Linux 6.6.8에서 7.2.8 커널로 옮긴 팀 " +
        "프로젝트입니다. 처음 옮긴 포팅본은 연구실 128코어 서버에서 원본의 0.53배였고, 병목을 찾아 " +
        "고친 팀 최종본은 논문 조건 fio 랜덤 쓰기가 원본의 1.40배(4,682 → 6,555 MiB/s)가 됐습니다. " +
        "저는 메타데이터 경로(C 파트)와 calclock 포팅, checkpoint.c 수정, 병목 세 곳(curseg 검사·" +
        "캐시라인 배치·extent 상한) 수정을 맡았습니다.",
      details: [
        "128코어 서버(EPYC 7713 × 2, SSD)의 논문 조건 fio 랜덤 쓰기: 처음 포팅본은 원본의 0.53배(4,781 → 2,533 MiB/s), 팀 최종본은 1.40배(4,682 → 6,555 MiB/s)이고 p99 지연은 40.5 → 16 µs입니다.",
        "제가 고친 병목: 쓰기마다 curseg 768개를 훑던 검사(CPU 시간의 73%), 한 캐시라인을 함께 쓰던 필드(3,488 → 4,892 MiB/s), extent 노드 상한(가장 긴 write() 34초 → 3초).",
        "한계: 원본 2회 중앙값 대 최종본 1회라 정식 판정이 아니며, YCSB B는 원본의 0.20–0.75배로 원인을 아직 모릅니다. 정확성은 VM에서 확인했습니다(실제 전원 차단은 아님).",
      ],
      media: {
        kind: "video",
        src: "/figures/delfs-linux-7-2-8-port/hover-cache-line.mp4",
        poster: "/figures/delfs-linux-7-2-8-port/hover-cache-line-poster.webp",
        alt: "코어 네 개의 개인 캐시에서 자주 쓰는 필드와 거의 안 쓰는 필드를 서로 다른 64바이트 캐시라인으로 떼어 놓는 애니메이션. 마지막 화면에 SSD 쓰기 처리량 3,488에서 4,892 MiB/s, 원본 6.6.8은 4,781 MiB/s라고 표시됩니다",
        width: 854,
        height: 480,
        caption: "캐시라인 분리 수정을 설명하는 팀 발표 자료의 애니메이션입니다(Manim).",
      },
    },
    {
      slug: "indory",
      title: "Indory — 실내 배송 로봇",
      meta: "캡스톤 · 2026",
      metaLink: { label: "github.com/capstone-indory", href: "https://github.com/capstone-indory" },
      summary:
        "실내 배송을 위한 로봇 시스템으로, Isaac Sim 환경 구축부터 실제 로봇의 teleoperation 데이터 " +
        "수집, VLA 학습·검증까지 참여했습니다. 카메라 영상과 행동 데이터 파이프라인, 모니터링·관제 " +
        "구성도 다뤘습니다.",
      details: [
        "NVIDIA Isaac Sim으로 로봇이 주행할 실내 환경을 구축했습니다.",
        "공개 저장소의 제 작업: VR 헤드셋(Quest) 브라우저의 WebXR 화면으로 양팔 로봇을 원격 조종하는 Mac 클라이언트(xlerobot-webxr)와, 원격조종·녹화·ACT 학습 도구를 담은 LeRobot 포크(indory_lerobot).",
        "실제 로봇의 teleoperation 시연 데이터로 VLA 모델을 학습·검증하고, 카메라 3대 영상과 행동 데이터를 AI 서버와 주고받는 파이프라인, 모니터링·관제를 구성했습니다.",
      ],
      media: {
        kind: "youtube",
        id: "DhAfgjuVP2I",
        poster: "/figures/indory/demo-thumb.webp",
        alt: "Indory 데모 영상의 한 장면: 로봇 팔이 비닐 포장 물체를 잡고 있고, 왼쪽 위에 카메라 3대 화면이 보입니다",
        width: 960,
        height: 540,
        caption: "Indory 데모 영상 (YouTube)",
      },
    },
  ],
  education: [
    {
      title: "중앙대학교 소프트웨어대학 소프트웨어학부",
      meta: "학사과정 3학년 재학",
    },
  ],
  coursework: [
    {
      title: "Stanford CS231A: Computer Vision — From 3D Reconstruction to Recognition",
      meta: "공개 강의 · 스터디 그룹 수강",
      summary:
        "카메라 모델과 캘리브레이션, 에피폴라 기하, 스테레오 및 다중 시점 3D 복원(SfM), 3차원 " +
        "point cloud 표현과 정합, 3D 인식까지 강의·과제 기반으로 학습했습니다.",
    },
  ],
  skills: [
    {
      name: "컴퓨터 비전 · 3D 복원",
      description:
        "컴퓨터 비전과 기하학에 대한 이해를 바탕으로, 여러 시점의 사진에서 공간 구조를 추정하고 " +
        "대규모 3D 복원을 수행할 수 있습니다.",
    },
    {
      name: "물리 기반 AI 연구",
      description:
        "물체의 움직임과 변화를 예측하는 AI를 연구합니다. 학습하지 않은 크기와 속도에서도 " +
        "물리적 특성을 유지하도록 모델을 설계하고 실험합니다.",
    },
    {
      name: "실험 설계 · 분석",
      description:
        "조건을 하나씩 바꾸는 비교 실험으로 모델의 한계를 분석하고, 개선 방향을 검증합니다.",
    },
    {
      name: "소프트웨어 개발 · 성능 개선",
      description:
        "사진 처리 앱과 센서 수집 프로그램을 구현하고, 파일 시스템의 처리 속도를 분석·개선한 " +
        "경험이 있습니다.",
    },
  ],
  contact: {
    heading: "Contact",
    lead: "연구와 프로젝트에 대한 문의는 이메일로 보내 주세요.",
    items: [
      { label: "Email", value: "hanbinftr55@cau.ac.kr", href: "mailto:hanbinftr55@cau.ac.kr" },
      { label: "GitHub", value: "github.com/hanbin5", href: "https://github.com/hanbin5" },
      { label: "Calendar", value: "공개 일정 (바쁨·한가함만 표시)", href: "/calendar/" },
    ],
  },
};

const en: AboutContent = {
  portraitAlt: "Hanbin Oh",
  kicker: "Research portfolio",
  name: "Hanbin Oh",
  lede:
    "I'm interested in AI that understands how the world works, including the physical laws that " +
    "govern it.",
  meta: [
    { label: "Name", value: "Hanbin Oh (오한빈)" },
    {
      label: "Affiliation",
      value: "Undergraduate (3rd year), School of Computer Science and Engineering, Chung-Ang University",
    },
    { label: "Interests", value: "World models, Physical AI, Generative models" },
    { label: "Email", value: "hanbinftr55@cau.ac.kr", href: "mailto:hanbinftr55@cau.ac.kr" },
    { label: "GitHub", value: "github.com/hanbin5", href: "https://github.com/hanbin5" },
  ],
  headings: {
    publications: "Publications",
    research: "Research experience",
    projects: "Projects",
    education: "Education",
    coursework: "Self-directed coursework",
    skills: "Skills",
  },
  readMore: "Read more →",
  detailsLabel: "Details",
  sectionsLabel: "On this page",
  showcaseLabel: "Selected work",
  playVideo: "Play demo video",
  publication: {
    figureAlt:
      "Simulation, DINO-WM, and PhD-WM rollouts of a pouring scene with a large water volume",
    figureCaption:
      "Pour Water (large water volume): simulation, DINO-WM, and ours. A post hoc observation from " +
      "one seed; the final water amount does not differ clearly.",
    venue:
      "School of Computer Science and Engineering, Chung-Ang University · Team 06, " +
      "CSE 59358-01 3D Machine Intelligence (Fall 2026)",
    tldr:
      "Frozen DINOv2 patch features are treated as a physical state, and each patch gets a dynamics " +
      "latent derived from its temporal derivative; a residual Transformer evolves both jointly. In " +
      "simulation it keeps out-of-distribution cloth sizes and plans PushT goals better than " +
      "DINO-WM. The results are empirical, over short rollouts and a few seeds.",
    details: [
      "Method: the patch features of a frozen DINOv2 ViT-S/14 are the visual latent, each patch gets a dynamics latent from its temporal change (a causal Savitzky–Golay derivative), and a residual Transformer predicts the changes of both together.",
      "Evaluation: out-of-distribution tests on ACWM-Phys Cloth Move and Pour Water and on a PyFleX Push Sand scene I built, plus PushT planning, compared against DINO-WM. All compared models share the same frozen DINOv2 encoder, and the averages in the cloth-size table are over 3 seeds.",
      "My role (per the report's Author Contributions): problem formulation, investigating the predictor's limits and forming hypotheses, the physics-centered experiments that led to the core architecture, and GPU experiments.",
    ],
  },
  research: [
    {
      slug: "3d-machine-intelligence",
      title: "3D Machine Intelligence: probing where a world model breaks",
      meta: "3D Machine Intelligence @ CAU · 2026.10 – 2026.12 · Course team project (Team 06)",
      summary:
        "In a course team project I reproduced DINO-WM and then moved the camera, cloth size, amount of " +
        "material and speed outside the training range to see where a world model breaks, and wrote up " +
        "the record. The released checkpoints' MPC success rates matched the paper within 0.02 (Rope " +
        "was not reproduced), and an unseen large cloth reverted to the size seen in training, which " +
        "longer training did not fix. These hypotheses led to PhD-WM under Publications above.",
      details: [
        "Reproduction: MPC success with the released checkpoints was 1.00 on PointMaze, 0.92 on PushT and 0.94 on Wall, within 0.02 of the paper; Rope was not reproduced (Chamfer distance 0.933 against the paper's 0.41).",
        "Probing the limits: with a moving camera the 5-step error rose from 0.20 to 3.79 (Rope), and a large cloth that should be 4,475 pixels was drawn at 1,836, and at 1,923 even after 8× more training.",
        "I focused on a failure where an AI's predictions slide back to the conditions it was trained on. Experiments that change the size of the cloth and the speed of objects helped me narrow down the cause, and I studied a prediction method that builds in physical structure.",
      ],
      media: {
        kind: "video",
        src: "/figures/3d-machine-intelligence/hover-cloth-ood-larger.mp4",
        poster: "/figures/3d-machine-intelligence/hover-cloth-ood-larger-poster.webp",
        alt: "ACWM-Phys Cloth Move with a cloth larger than any seen in training. In Real on the left the cloth spreads wide, while in Model on the right it is drawn at the small size seen in training",
        width: 896,
        height: 448,
        caption:
          "An ACWM-Phys Cloth Move simulation with a cloth outside the training range (about 2.5×). Real is on the left and the DINO-WM rollout on the right.",
      },
    },
    {
      slug: "u-are-me",
      title: "Reproducing and extending U-ARE-ME",
      meta: "Spatial Intelligence Lab @ CAU · 2025.09 – 2026.02 · Undergraduate researcher",
      summary:
        "I reproduced work on estimating camera rotation and its uncertainty from a single RGB frame " +
        "under the Manhattan World assumption, and analyzed the instability in fast motion-transition " +
        "segments and the relationship between shake and error. I considered a Mixture of Manhattan " +
        "World and motion-blur-based optical flow as extensions.",
      details: [
        "Based on Uncertainty-Aware Rotation Estimation in Manhattan Environments (arXiv:2403.15583).",
        "What I did: reproduced the official implementation, defined the unstable segments, and designed a metric that quantifies shake.",
        "The extensions (a Mixture of Manhattan World and motion-blur-based optical flow) were taken as far as the design stage.",
      ],
    },
  ],
  projects: [
    {
      slug: "inner-king",
      title: "Inner-king: practicing knife work in a kitchen built from one cooking video",
      meta: "Capstone Design (1) @ CAU · Fall 2026 · Team of 3",
      summary:
        "A project that rebuilds a simulated kitchen from a single video of someone cooking, then " +
        "trains robot policies on demonstrations made with a tofu-cutting simulator in which only the " +
        "path of the blade splits the tofu. I worked on connecting the pipeline, the cutting " +
        "simulator, demonstration generation, and policy training and evaluation. In simulation, a " +
        "single-cut policy succeeded on 45 of 50 unseen layouts; the dicing ACT policies succeeded on " +
        "6–22 of 40 trials in the training scene and 0 of 20 in unseen scenes.",
      details: [
        "Pipeline: a 313-second cooking video → object recognition, 3D shapes and mass estimates → a simulated kitchen → only the tofu turned into 78,080 MPM particles so that it splits only where the blade passes → demonstrations → ACT policy training and evaluation.",
        "Cutting physics: pressing the same tofu straight down took 0.26 N on average and still left one piece, while a push-slice needed about a quarter of that, 0.061 N, and gave two pieces (simulator measurements).",
        "Limits: every result is in simulation; nothing was tested on a real robot or real food. Retraining with the same settings gave 22/40 and 6/40, so one training seed cannot be used to judge a policy.",
      ],
      media: {
        kind: "video",
        src: "/figures/inner-king/hover-dice-demo.mp4",
        poster: "/figures/inner-king/hover-dice-demo-poster.webp",
        alt: "A simulation in the reconstructed kitchen: a white robot arm slices tofu on a cutting board with a knife, with two camera views on the right",
        width: 800,
        height: 494,
        caption:
          "A Franka arm dicing tofu in the simulated kitchen (2× speed). The demonstration is generated from a predefined cutting motion; it is not the result of a trained policy.",
      },
    },
    {
      slug: "iot-smartphone-floor-tracking",
      title: "IoT: activity and floor recognition from smartphone sensors",
      meta: "2026.11 – present",
      summary:
        "A two-person team project on tracking walking, stairs, elevator rides and the current floor " +
        "using only smartphone sensors (accelerometer, gyroscope, magnetometer, barometer). I built " +
        "the iPhone collection app and the web sensor server, and sped up the elevator decision, which " +
        "the barometer made late, with a detector that watches the shape of the vertical acceleration " +
        "at departure and stop. On the same recordings the median time to notice a departure went " +
        "from 2.9 s to 1.8 s and an arrival from 3.5 s to 0.4 s.",
      details: [
        "I built the iPhone sensor collection app and the web sensor server; the app records even without a server (local-first).",
        "Elevator detector: it finds, with a CUSUM (cumulative sum), the shape where vertical acceleration stays on one side for 2.4–3.5 s after departure. Departure 2.9 → 1.8 s (20 rides), arrival 3.5 → 0.4 s (18 rides), medians.",
        "Limits: measured on the same recordings used to set the thresholds, with ground-truth times taken from the same accelerometer. Only 3 labelled recordings (5 rides) contain elevators, so the accuracy change 87.6 → 88.4% does not generalize.",
      ],
      media: {
        kind: "images",
        items: [
          {
            src: "/figures/iot-smartphone-floor-tracking/ride-acceleration.webp",
            alt: "Two plots of an elevator ride's vertical acceleration, aligned to the moment of departure and the moment of arrival. After departure it accelerates to one side at about 0.5 m/s² for 2–3 s, and before arrival it accelerates to the other side",
            width: 1440,
            height: 592,
          },
        ],
        caption:
          "Vertical acceleration of the elevator rides found in 62 recordings, aligned to departure (20 rides) and arrival (19 rides). The thick line is the median.",
      },
    },
    {
      slug: "relight-webcam-id-photo",
      title: "relight: background separation for a webcam ID-photo app",
      meta: "2026.11 – 2026.12",
      summary:
        "A four-person team's desktop app that turns webcam video into résumé and ID photos. I " +
        "implemented the first end-to-end prototype and the background separation (Module B), then " +
        "added a mode that feeds an automatic trimap to a pretrained FBA matting model and a MODNet " +
        "comparison path. The FBA path ran at 3.66 fps in an offscreen measurement, short of the " +
        "real-time target (24 fps), and I make no accuracy claim.",
      details: [
        "A four-person team app that evens out lighting with a face mesh, replaces the background and checks seven rules before the shutter.",
        "My part: the first end-to-end prototype and the background separation (Module B).",
        "The FBA path took 273.1 ms per frame (3.66 fps), short of the 24 fps real-time target.",
      ],
      media: {
        kind: "images",
        items: [
          {
            src: "/figures/relight-webcam-id-photo/shot5-before.webp",
            alt: "The face area of my webcam photo shot5, in a khaki jacket; the left cheek is darker than the right",
            width: 640,
            height: 640,
            caption: "Input (shot5)",
          },
          {
            src: "/figures/relight-webcam-id-photo/shot5-relit.webp",
            alt: "The same photo after relight's lighting correction; the left cheek is brighter and both sides match more closely",
            width: 640,
            height: 640,
            caption: "Relit (R_LR 1.24 → 1.00)",
          },
        ],
        caption:
          "Rendered by me with this project's tools/process_image.py (main 7c55946, strength 1.0, original wall kept). Apart from cropping the same region and placing the two side by side, nothing is retouched.",
      },
    },
    {
      slug: "delfs-linux-7-2-8-port",
      title: "DeLFS: porting to Linux 7.2.8",
      meta: "2026.10 – 2026.11",
      summary:
        "A team project that moved DeLFS, a log-structured file system for many-core servers, from " +
        "Linux 6.6.8 to the 7.2.8 kernel. The first port ran at 0.53× the original on the lab's " +
        "128-core server; after the bottlenecks were found and fixed, the team's final build " +
        "reached 1.40× on the paper's fio random-write workload (4,682 → 6,555 MiB/s). I ported the " +
        "metadata path (part C) and calclock, fixed checkpoint.c, and fixed three of the bottlenecks " +
        "(the curseg scan, the cache-line layout and the extent cap).",
      details: [
        "Paper-condition fio random write on the 128-core server (EPYC 7713 × 2, SSD): the first port reached 0.53× of the original (4,781 → 2,533 MiB/s), the team's final build 1.40× (4,682 → 6,555 MiB/s), with p99 latency 40.5 → 16 µs.",
        "Bottlenecks I fixed: a per-write scan of 768 cursegs (73% of CPU time), fields sharing one cache line (3,488 → 4,892 MiB/s), and the extent-node cap (longest write() 34 s → 3 s).",
        "Limits: original median of 2 runs versus 1 run of the final build, so not a formal verdict; YCSB B reached 0.20–0.75× of the original and the cause is still unknown. Correctness was checked in VMs (no real power cut).",
      ],
      media: {
        kind: "video",
        src: "/figures/delfs-linux-7-2-8-port/hover-cache-line.mp4",
        poster: "/figures/delfs-linux-7-2-8-port/hover-cache-line-poster.webp",
        alt: "Animation of four CPU private caches where often-written and rarely-written fields are moved onto separate 64-byte cache lines. The last frame shows SSD write throughput going from 3,488 to 4,892 MiB/s, with the original 6.6.8 at 4,781 MiB/s",
        width: 854,
        height: 480,
        caption: "Animation from the team's presentation, explaining the cache-line fix (Manim).",
      },
    },
    {
      slug: "indory",
      title: "Indory: an indoor delivery robot",
      meta: "Capstone · 2026",
      metaLink: { label: "github.com/capstone-indory", href: "https://github.com/capstone-indory" },
      summary:
        "A robot system for indoor delivery. I took part from building the Isaac Sim environment " +
        "through collecting teleoperation data on the real robot to training and validating a VLA " +
        "model, and also worked on the camera and action-data pipeline and the monitoring and " +
        "control setup.",
      details: [
        "Built the indoor driving environment for the robot in NVIDIA Isaac Sim.",
        "My work in the public repositories: a Mac client that teleoperates a dual-arm robot from the WebXR page of a VR headset (Quest) browser (xlerobot-webxr), and a LeRobot fork with teleoperation, recording and ACT training tools (indory_lerobot).",
        "Trained and validated a VLA model on teleoperation demonstrations from the real robot, and set up the pipeline that exchanges three camera streams and robot action data with an AI server, plus monitoring and control.",
      ],
      media: {
        kind: "youtube",
        id: "DhAfgjuVP2I",
        poster: "/figures/indory/demo-thumb.webp",
        alt: "A frame of the Indory demo video: a robot arm grasping a bagged object, with three camera views in the top left",
        width: 960,
        height: 540,
        caption: "Indory demo video (YouTube)",
      },
    },
  ],
  education: [
    {
      title: "School of Computer Science and Engineering, Chung-Ang University",
      meta: "Undergraduate program, 3rd year (enrolled)",
    },
  ],
  coursework: [
    {
      title: "Stanford CS231A: Computer Vision — From 3D Reconstruction to Recognition",
      meta: "Open course · taken with a study group",
      summary:
        "Through lectures and assignments I studied camera models and calibration, epipolar " +
        "geometry, stereo and multi-view 3D reconstruction (SfM), 3D point-cloud representation and " +
        "registration, and 3D recognition.",
    },
  ],
  skills: [
    {
      name: "Computer vision & 3D reconstruction",
      description:
        "Building on an understanding of computer vision and geometry, I can estimate spatial " +
        "structure from photos taken at multiple viewpoints and carry out large-scale 3D " +
        "reconstruction.",
    },
    {
      name: "Physics-based AI research",
      description:
        "I research AI that predicts how objects move and change. I design and test models that " +
        "aim to keep physical properties intact at sizes and speeds not seen in training.",
    },
    {
      name: "Experimental design & analysis",
      description:
        "I run comparison experiments that change one condition at a time to analyze a model's " +
        "limits and to test directions for improvement.",
    },
    {
      name: "Software development & performance",
      description:
        "I have experience implementing a photo-processing app and a sensor-recording program, and " +
        "analyzing and improving the processing speed of a file system.",
    },
  ],
  contact: {
    heading: "Contact",
    lead: "For questions about my research and projects, email is the best way to reach me.",
    items: [
      { label: "Email", value: "hanbinftr55@cau.ac.kr", href: "mailto:hanbinftr55@cau.ac.kr" },
      { label: "GitHub", value: "github.com/hanbin5", href: "https://github.com/hanbin5" },
      { label: "Calendar", value: "Public schedule (free/busy only)", href: "/calendar/" },
    ],
  },
};

export const about: Record<Lang, AboutContent> = { ko, en };
