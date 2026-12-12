---
title: "PhD-WM: 패치 단위 동역학 잠재변수를 이용한 World Model"
dek: "고정된 DINOv2 시각 특징에 시간 변화에서 얻은 동역학 잠재변수를 더해, 학습 분포 밖의 변형체와 입자 장면을 예측하는 world model을 만들었습니다."
date: 2026-12-12T09:07:00+09:00
category: "Log"
readtime: "10분 분량"
tags:
  - phd-wm
  - world-model
  - dino-wm
  - robotics
publish: true
---

> [!tldr] 한눈에 보기
> PhD-WM은 고정된 DINOv2의 patch feature를 시각 상태로 사용하고, feature의 시간 미분으로 얻은 dynamics latent를 함께 예측하는 world model입니다.
> 팀은 ACWM-Phys의 변형체·입자 장면과 PushT planning에서 모델을 평가했습니다. 큰 천의 크기 예측과 일부 planning 결과에서 기준 모델보다 나은 수치를 보였지만, 결과는 실험 설정과 제한된 seed에 따른 경험적 관찰입니다.
> 저는 문제 정의, predictor 한계 조사와 가설 수립, 핵심 구조로 이어진 물리 중심 실험, GPU 실험을 맡았습니다. 보고서의 Author Contributions와 공개 저장소의 PR에서 확인할 수 있는 범위로 제 역할을 구분했습니다.
> 현재 공개 자료에는 프로젝트 페이지와 PDF가 있으며, arXiv·DOI·학회 게재 정보는 확인되지 않았습니다.

## 배경과 목표

World model은 현재 관측과 행동을 바탕으로 환경이 어떻게 변할지 예측하며, 계획 알고리즘은 그 예측을 사용해 행동을 선택합니다. 이미지가 그럴듯하게 생성되어도 실제 물리 상태를 맞힌다는 뜻은 아닙니다. 특히 학습 때 보지 못한 크기나 물리량을 만났을 때, 예측이 훈련 분포에서 익숙한 모습으로 되돌아가거나 오차가 긴 rollout 동안 누적될 수 있습니다.

물리 기반 모델은 위치, 속도, 방정식 같은 구조를 명시해 이 문제를 다루지만, 영상만 받는 world model은 그런 물리량을 직접 알지 못합니다. PhD-WM의 질문은 이미지에서 얻은 강한 시각 표현을 유지하면서 동역학을 어떻게 표현할 수 있느냐였습니다. 프로젝트는 frozen DINOv2의 patch feature를 시각 상태로 삼고, 각 patch의 시간 변화에서 dynamics latent를 구성해 두 표현을 함께 예측하는 방식을 제안합니다.

PhD-WM은 **CSE 59358-01 3D Machine Intelligence** 수업의 Team 06, Task T12 프로젝트로 진행했습니다. 논문 제목은 *PhD-WM: Patch-level phase-space Dynamics World Model*이며, 공개 저장소에서 모델의 별칭을 PT-C로 부릅니다. “CVPR 2027” 표시는 원고 템플릿 설정일 뿐, 공개 자료에서 확인되는 학회 발표나 게재를 뜻하지 않습니다.

## 프로젝트와 팀

| 구분 | 확인 가능한 기여 |
|---|---|
| 팀 전체 | 제안한 patch-level state와 residual Transformer predictor를 구현하고, cloth size·pour water·push sand의 OoD 실험 및 PushT planning을 평가했습니다. 논문은 실험 설계와 수치, ablation, 한계를 정리합니다. |
| 제가 한 일 | 논문 Author Contributions에 문제를 정식화하고, 더 큰 predictor와 더 긴 학습으로 모델 한계를 살폈으며, 핵심 구조로 이어진 물리 중심 실험과 가설을 개발하고 GPU 실험을 수행했다고 기록되어 있습니다. 공개 `paper` 저장소의 PR #1과 #2는 제가 실험 결과와 부록을 작성·수정한 문서 이력을 보여 줍니다. |

모델과 실험 코드는 공개 저장소 [`PhD-WM`](https://github.com/jongmin-s-multicore/PhD-WM)에 있으며, 보고서 원고는 별도의 [`paper` 저장소](https://github.com/jongmin-s-multicore/paper)에 있습니다. 구현은 DINO-WM 기반 코드를 실험별 폴더와 공통 모델 코드로 재구성한 형태입니다. 데이터와 체크포인트 중 공개된 것은 Hugging Face의 [PT-C 모델 저장소](https://huggingface.co/hanbin5/ptc-cloth), [cloth-sim 데이터셋](https://huggingface.co/datasets/hanbin5/cloth-sim), [cloth-sim-eval 데이터셋](https://huggingface.co/datasets/hanbin5/cloth-sim-eval)에서 확인할 수 있습니다.

## 접근

### 시각 상태와 동역학 상태

각 영상 프레임은 고정된 DINOv2 ViT-S/14 인코더를 통과합니다. 인코더가 만든 각 patch feature를 학습 데이터 통계로 표준화한 값이 visual latent $q$입니다. patch별 $q$의 시간 변화를 causal Savitzky–Golay 미분으로 계산해 dynamics latent $p$를 초기화합니다. 이 설계는 명시적인 속도 센서나 장면별 물리 방정식을 입력하지 않고, 이미지 표현의 변화율을 상태의 일부로 다룹니다.

모델은 각 patch에서 $q$, $p$, action embedding을 이어 붙여 입력으로 만듭니다. action은 1D convolution으로 임베딩되고, residual Transformer는 patch 사이의 상호작용을 보면서 두 latent의 변화량 $\Delta q$와 $\Delta p$를 출력합니다. 다음 상태는 기존 값에 변화량을 더해 얻습니다. 따라서 특정한 Hamiltonian 또는 물리 법칙을 강제로 따르도록 하기보다, patch feature 안에서 복잡한 상호작용을 학습하도록 설계했습니다.

학습은 autoregressive 방식으로 모델 자신의 출력을 다시 입력하며 7 step을 예측하도록 구성했습니다. visual latent와 dynamics latent의 예측 오차를 각각 MSE로 계산해 함께 최적화합니다. 논문에 적힌 핵심 설정은 224×224 입력, 196개 patch, patch feature 차원 384, Transformer 깊이 6, 16개 attention head, batch 8, AdamW learning rate $5\times10^{-5}$, 61,170 step입니다. 모델을 이미지로 확인하기 위한 decoder는 선택 사항이며, predictor 학습의 역전파에는 사용하지 않습니다.

![PhD-WM의 patch-level visual 및 dynamics latent, residual predictor, 학습 흐름을 나타낸 방법 개요](/figures/phd-wm/method-overview.webp)
*그림 1. frozen DINOv2 feature로부터 visual latent와 시간 미분 기반 dynamics latent를 만들고, residual Transformer가 두 상태를 함께 업데이트하는 구조입니다.*

### 평가 구성

주요 OoD 평가는 ACWM-Phys의 Cloth Move와 Pour Water, 그리고 직접 만든 PyFleX Push Sand 장면에서 진행했습니다. Cloth Size 실험은 PyFleX로 크기를 바꾼 cloth 데이터를 생성해 학습에서는 기본 크기의 0.60, 0.80, 1.25, 1.60배를 사용하고, 평가에서는 0.10, 0.26, 0.40, 2.00, 2.48, 4.2배 크기를 사용했습니다. 천 크기 지표 $u$는 rollout에서 예측한 크기가 실제 OoD 크기에서 가장 가까운 훈련 크기 쪽으로 얼마나 이동하는지 측정하며, 0은 실제 크기 유지, 1은 가장 가까운 훈련 크기까지 이동한 상태를 뜻합니다.

모든 주요 비교 모델은 같은 frozen DINOv2 ViT-S/14 encoder를 공유합니다. DINO-WM은 teacher-forced 학습과 autoregressive 학습 두 조건으로 비교했고, PhD-WM도 두 학습 절차를 평가했습니다. Cloth Size의 표에 보고된 평균은 3개 seed, model step 4–12 기준입니다. Pour Water의 early-fill 관찰은 rollout을 살펴본 뒤 정한 사후 분석이며, 논문은 이 결과가 한 seed에 기반하고 최종 물의 양 차이는 명확하지 않다고 밝힙니다.

## 결과

### 학습에 없던 천 크기

학습에 사용하지 않은 2.00, 2.48, 4.2배 천에서 PhD-WM의 autoregressive $u$는 각각 0.132, 0.149, 0.186이었습니다. DINO-WM의 teacher-forced 값은 같은 순서로 0.361, 0.281, 0.296이었습니다. 따라서 논문은 이 조건에서 PhD-WM의 $u$가 각각 63%, 47%, 37% 낮았다고 보고합니다. 다만 DINO-WM도 autoregressive로 학습한 비교에서는 2.00배와 2.48배 차이가 0.05 미만이어서, 모든 조건에서 같은 폭의 개선이 확인된 것은 아닙니다.

![훈련 범위 밖 cloth size에 대한 각 모델 rollout의 예측 크기 비율](/figures/phd-wm/size-readout.webp)
*그림 2. 훈련 크기는 0.60–1.60배이며, 그래프는 학습에 쓰지 않은 크기에서 rollout의 천 픽셀 수와 실제 크기의 관계를 보여 줍니다. 주요 평균은 3개 seed, model step 4–12입니다.*

질적 비교의 4.2배 천 사례에서는 두 DINO-WM 설정이 rollout에서 천 크기를 더 작게 예측하는 장면이 보이고, PhD-WM은 더 많은 천 영역을 유지합니다. 이 그림은 단일 episode의 예시이므로 정량 표를 대신하지 않습니다.

![4.2배 cloth 한 episode의 실제 영상과 모델 rollout 비교](/figures/phd-wm/cloth-42-rollout.webp)
*그림 3. 학습 크기 범위를 벗어난 4.2배 cloth의 단일 episode를 model step 4, 8, 12에서 비교한 정성 결과입니다.*

### 물과 모래, 구성 요소 분석

Pour Water의 high-water split에서 실제 stream이 목표 상자에 도달하기 전 early-fill 값은 DINO-WM 0.546, PhD-WM 0.011이었습니다. 실제 값은 0.007이며, 논문은 이를 물이 들어오는 시점 예측이 더 실제와 가까운 관찰로 해석합니다. 하지만 이 분석은 사후 관찰이며 한 seed입니다. 최종 물의 양 보존 차이는 통계적으로 명확하지 않았고, PhD-WM이 전체 물을 더 적게 그리는 경향도 보고됐습니다.

Push Sand OoD 평가에서 sand amount retention은 한 가지 양으로 학습했을 때 PhD-WM 0.641, DINO-WM 0.539였고, 세 가지 양으로 학습했을 때는 각각 0.909와 0.841이었습니다. 두 조건 모두 2배 양으로 평가했고, autoregressive 결과는 두 seed 평균입니다. 다만 마지막 관측 프레임을 그대로 복사하는 단순 기준선이 0.927을 기록했습니다. 논문은 모델들이 실제 장면보다 모래를 적게 움직이는 점을 함께 고려해야 한다고 지적합니다.

4.2배 천에서의 ablation은 residual 출력, patch-wise projection, dynamics latent를 순차적으로 더한 결과를 비교합니다. DINO-WM teacher-forced 기준의 $u$는 0.296이었고, autoregressive 학습만 적용하면 0.310이었습니다. 이후 residual 출력에서 0.233, patch-wise projection에서 0.215, dynamics latent를 포함한 PhD-WM에서 0.186으로 내려갔습니다. 이 수치는 각 설계 요소가 결과에 어떻게 기여했는지 보는 ablation이며, 단일 구성요소가 일반적인 물리 법칙 학습을 증명하는 것은 아닙니다.

### Planning

PushT planning은 MPC-CEM으로 평가했습니다. 논문에 따르면 목표가 25 step 떨어진 조건에서 성공률은 PhD-WM 0.84, DINO-WM 0.72였고, 50 step 조건에서는 각각 0.40과 0.17이었습니다. 가장 먼 목표 조건에서는 PhD-WM이 20쌍 중 4쌍, DINO-WM은 20쌍 중 0쌍을 성공시켰습니다. 이 planning 비교는 한 seed 결과입니다. 목표가 25 step 떨어진 조건에서 DINO-WM에 한 프레임 history만 제공한 별도 비교에서는 DINO-WM 41/50, PhD-WM 42/50으로 비슷한 결과였습니다.

![PushT MPC-CEM의 계획 거리별 성공률과 visual latent 오차 비교](/figures/phd-wm/pusht-planning.webp)
*그림 4. PushT planning 성공률은 한 seed이며, 왼쪽은 25 step·50 step·더 먼 목표 조건, 오른쪽은 rollout step에 따른 visual latent MSE를 나타냅니다.*

## DINO-WM 재현 실험

같은 프로젝트 기간에 공개 DINO-WM 체크포인트와 코드의 계획 결과도 재현했습니다. 공개 체크포인트를 사용한 PointMaze, PushT, Wall의 MPC-CEM 성공률은 각각 1.00, 0.92, 0.94였으며, 원 논문은 0.98, 0.90, 0.96을 보고했습니다. 세 차이는 모두 0.02였고, 저장소의 실험 기록은 50 episode의 이항 표준오차 범위 안이라고 설명합니다. 공개 checkpoint가 없었던 Rope와 Granular는 직접 학습했으며, Granular Chamfer distance는 0.216으로 논문 0.26과 같은 수준이었지만 Rope는 0.933으로 논문 0.41을 재현하지 못했습니다.

이 재현 기록은 모델의 장점만 모아 둔 결과가 아닙니다. Open-loop CEM의 Wall 성공률은 설정에 따라 논문보다 낮았고, Rope의 직접 학습·평가 결과는 기준 논문과 차이가 있었습니다. 모델·데이터·planning protocol과 결과별 제한은 [`thread0`의 이슈 #1](https://github.com/jongmin-s-multicore/thread0/issues/1) 및 [이슈 #2](https://github.com/jongmin-s-multicore/thread0/issues/2)에 공개되어 있습니다. 재현에서 PhD-WM에 이르기까지 프로젝트 전체의 실험 과정(카메라, ACWM-Phys, 천 크기, LeHami, PT-C 메커니즘 검사)은 [3D Machine Intelligence 실험 기록](/posts/3d-machine-intelligence/)에 따로 정리했습니다.

## 한계와 남은 질문

논문 결과는 empirical evaluation이며, dynamics latent와 residual patch-wise update가 왜 OoD 예측에 도움이 되는지 설명하는 이론은 제시하지 않습니다. Locality, velocity dependence, latent force를 살핀 분석도 이득의 원인을 설명하지 못했습니다. 보고된 주요 비교는 9-step rollout에 집중되어 있고, 더 긴 rollout에서는 예측한 천이 흐려지고 조각나는 현상이 확인됐습니다. seed 수도 실험마다 다릅니다. Cloth Size는 3개, Push Sand는 2개, Pour Water와 PushT는 1개입니다.

따라서 현재 결과는 제한된 시뮬레이션 환경과 평가 범위 안에서의 관찰로 읽어야 합니다. 실제 환경에서의 성능, 더 긴 horizon에서의 안정성, 다양한 물리 조건에 대한 일반화는 이 자료만으로 결론낼 수 없습니다. 또한 공개 자료에는 arXiv ID, DOI, 학회 수락 또는 게재 정보가 없습니다. 지금 확인 가능한 공개본은 프로젝트 페이지와 GitHub에 올라온 PDF입니다.

## 참고 링크

- [보고서 PDF](https://github.com/jongmin-s-multicore/paper/blob/main/main.pdf)
- [PhD-WM 프로젝트 페이지](https://jongmin-s-multicore.github.io/PhD-WM/)
- [PhD-WM 코드 및 실험 README](https://github.com/jongmin-s-multicore/PhD-WM)
- [PT-C 모델과 체크포인트](https://huggingface.co/hanbin5/ptc-cloth)
- [cloth-sim 데이터셋](https://huggingface.co/datasets/hanbin5/cloth-sim) · [평가 데이터셋](https://huggingface.co/datasets/hanbin5/cloth-sim-eval)
- [ACWM-Phys 논문](https://arxiv.org/abs/2605.08567) · [PyFleX](https://github.com/YunzhuLi/PyFleX)
- [DINO-WM 논문](https://arxiv.org/abs/2411.04983) · [재현 이슈 #1](https://github.com/jongmin-s-multicore/thread0/issues/1) · [재현 이슈 #2](https://github.com/jongmin-s-multicore/thread0/issues/2)
- 보고서 실험 기록: [Section 4 추가 PR #1](https://github.com/jongmin-s-multicore/paper/pull/1) · [용어 및 제한 수정 PR #2](https://github.com/jongmin-s-multicore/paper/pull/2)
