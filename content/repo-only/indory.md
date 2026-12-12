---
title: "Indory: 실내 배송 로봇 시스템과 시뮬레이션"
dek: "Isaac Sim 실내 환경, 로봇 teleoperation 데이터 수집, VLA 학습·검증, 카메라 영상과 행동 데이터의 전송 및 관제 기능을 연결한 캡스톤 프로젝트입니다."
date: 2026-12-12T09:00:00+09:00
category: "Log"
readtime: "6분 분량"
tags:
  - indory
  - indoor-robot
  - isaac-sim
  - vla
publish: true
---

> [!tldr] 한눈에 보기
> Indory는 실내 라스트마일 배송 구간을 자율 주행으로 처리하는 로봇 시스템을 목표로 한 캡스톤 프로젝트입니다.
> 저는 NVIDIA Isaac Sim에서 주행할 실내 환경을 구성하고, 실제 로봇의 teleoperation 시연 데이터부터 VLA 학습·검증까지 이어지는 흐름에 참여했습니다.
> 시스템 구성에는 카메라 3대의 데이터를 AI 서버로 보내고, 로봇 행동 데이터를 되받는 파이프라인과 상태 확인·제어를 위한 모니터링 및 관제 기능이 포함됩니다.

## 배경과 목표

실내 배송은 건물 안에서 물품을 목적지까지 옮기는 과정입니다. Indory는 이 실내 구간을 로봇 자율 주행으로 처리하는 시스템을 구현하는 캡스톤 프로젝트입니다. 시뮬레이션 환경, 로봇 조작과 데이터 수집, 학습, 운영 상태 확인을 각각 따로 끝내지 않고 하나의 작업 흐름으로 다루는 것이 프로젝트의 범위였습니다.

## 프로젝트와 역할

Indory 프로젝트는 `capstone-indory` GitHub 조직에서 공개적으로 소개됩니다. 조직의 공개 저장소 중 `indoors-web` README는 React + Tailwind 기반 frontend와 Java Spring Boot backend로 구성된 실내 배송 로봇 MVP 관제 웹을 설명합니다. 공개 저장소에는 Gazebo Navigation Test, ROS 서버 등도 있습니다. 이 공개 README들은 시스템 구성의 일부를 보여 줍니다.

| 구분 | 내용 |
|---|---|
| 프로젝트 | 실내 배송 로봇의 시뮬레이션·데이터·학습·운영 흐름을 다룬 캡스톤 |
| 제가 참여한 범위 | Isaac Sim 실내 주행 환경 구축, 실제 로봇 teleoperation 환경과 시연 데이터 수집, 수집한 데이터로 VLA 모델 학습 및 성능 검증 |
| 시스템 연결 | 카메라 3대의 영상 데이터를 AI 서버로 전송하고 로봇 행동 데이터를 되받는 파이프라인, 상태 모니터링과 제어를 위한 관제 시스템 통합 |

프로젝트 정보와 코드 위치는 [capstone-indory 조직](https://github.com/capstone-indory)에서 확인할 수 있습니다. 시뮬레이션을 사용해 환경을 준비하고 실제 로봇 시연 데이터를 다루는 부분은, 가상 환경의 설정만으로 끝나는 것이 아니라 이후 학습과 운영 구성까지 이어지는 흐름의 한 부분이었습니다.

## 접근

### 실내 환경을 시뮬레이션으로 준비

로봇이 주행할 실내 공간을 NVIDIA Isaac Sim 위에 구성했습니다. 시뮬레이션 환경은 주행할 공간을 가상으로 준비하는 역할을 하며, 실제 로봇에서 수집되는 시연 데이터와 별개로 개발 과정에서 환경을 다룰 수 있게 합니다.

### 실제 로봇 시연을 데이터로 연결

실제 로봇에서는 사람이 조작하는 teleoperation 환경을 구축해 시연 데이터를 수집했습니다. 수집된 시연을 VLA 모델의 학습에 사용하고, 학습 이후에는 모델 성능을 검증했습니다. 이 흐름을 통해 프로젝트는 로봇 행동을 만드는 모델과 실제 로봇 환경 사이의 연결을 다뤘습니다.

이 글에는 모델 구조, 학습 데이터의 규모와 종류, 학습 설정, 평가 지표와 수치가 없고, 모델 성능이나 자율 주행 성공률도 제시하지 않습니다.

### 영상과 행동 데이터의 왕복

시스템 측면에서는 카메라 3대에서 오는 데이터를 AI 서버로 전송하고, 로봇의 행동 데이터를 실시간으로 되받는 파이프라인을 설계했습니다. 그리고 로봇 상태를 확인하고 제어할 수 있도록 모니터링·관제 시스템을 통합했습니다. 공개된 `indoors-web` README는 운영자 대시보드, 로봇·작업·지도 조회, 이벤트 및 telemetry 로그를 포함하는 MVP 웹의 구성을 설명합니다. 제가 맡은 범위는 위 표의 항목입니다.

## 결과

Indory에서 정리할 수 있는 결과는 여러 개발 단계를 연결한 시스템 구성입니다. 실내 시뮬레이션을 만들고, 실제 로봇 조작을 통해 데이터를 모으며, 그 데이터로 VLA 학습과 검증을 수행했습니다. 카메라 영상 및 행동 데이터를 주고받는 통신 파이프라인과 모니터링·관제 기능을 함께 다뤘습니다.

이 글은 통합 시스템의 정량 성능이나 배송 성공률을 제시하지 않으며, 숫자 benchmark나 실제 배송 성능, 특정 기능의 배포 완료도 다루지 않습니다.

### 데모 영상

<a class="video-facade" href="https://www.youtube.com/watch?v=DhAfgjuVP2I" data-youtube="DhAfgjuVP2I" data-title="Indory 데모 영상"><img src="/figures/indory/demo-thumb.webp" alt="Indory 데모 영상의 대표 장면" width="960" height="540" loading="lazy" decoding="async"><span class="video-facade-play" aria-hidden="true"></span><span class="video-facade-label">YouTube에서 재생</span></a>

## 한계와 남은 질문

이 글은 시뮬레이션 세부 사양, 로봇 하드웨어 구성, 통신 지연, 카메라 데이터 처리 방식, VLA 학습 조건과 평가 결과를 다루지 않습니다. 시스템 구성의 개요만 설명하며, 각 모듈의 성능이나 현장 운영 수준을 비교하는 결론은 내리지 않습니다.

## 참고 링크

- [capstone-indory GitHub 조직](https://github.com/capstone-indory)
- [Indoory 관제 웹 저장소](https://github.com/capstone-indory/indoors-web)
- [Gazebo Navigation Test 저장소](https://github.com/capstone-indory/gz-nav-sim)
- [Isaac Sim 접속 메모](/posts/isaac-sim/)
- [Indory 데모 영상](https://www.youtube.com/watch?v=DhAfgjuVP2I)
