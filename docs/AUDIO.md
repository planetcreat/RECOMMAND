# 오디오 안내

v0.6.4-preview 개발판(preview.1부터, 현재 preview.8 후보)의 기능이다. 공개 안정판 v0.6.3에는 들어 있지 않다.

## 음악

통합 실행판은 메인 테마와 행성곡 네 곡을 스테레오 Opus 음원으로 내장하고 Web Audio에서 루프 재생한다. 기본은 꺼짐이다. 오른쪽 위 배경음악 메뉴에서 켜기·끄기와 음량을 조절한다. 음악 설정은 `recommand-music-v1`에 보관하며 게임 진행 기록과 분리한다.

- 메인 테마 「첫 신호」는 120 BPM의 32마디 곡이다. 하프 리듬과 피아노 저음 위로 플루트가 주제를 연주한다. 중간에는 피아노와 첼로가 주제를 이어받고, 48초에 주제가 돌아올 때 직접 합성한 저음·화음·종 계열 소리가 합주에 들어온다. 오프닝과 엔딩 크레딧에 사용한다. 인코딩 경계 양쪽으로 0.12초의 연주를 따로 담아 두고, 재생은 그 안쪽 64초를 반복한다.
- 메인 테마의 플루트는 구절의 첫음과 긴 음이 서로 다른 속도로 커지며, 구절 끝에서는 음이 작아지면서 고음 성분도 줄어든다.
- 행성곡 네 곡은 작은 오케스트라 편성이다. 곡마다 편성이 네 단계 안팎으로 바뀐다.

| 곡 | 길이 | 박자·빠르기(평균) | 흐름 |
|---|---|---|---|
| 유온 「남겨진 숨」 | 90초, 32마디 | 4/4, 약 85 | 플루트·하프·피치카토 → 바이올린·오보에 → 오보에와 클라리넷의 문답 → 전체 합주 |
| 쇄해 「닻 아래의 물결」 | 92초, 44마디 | 6/8, 큰 박 약 57 | 첼로·하프 → 오보에의 대답 → 호른·트레몰로·팀파니 → 두 선율이 함께 |
| 무명 「눈에 남은 이름」 | 88초, 36마디 | 3/4, 약 74 | 하프·종·클라리넷 → 왈츠 → 호른·첼로 → 전체 합주 |
| 환성 「대답이 닿는 궤도」 | 92초, 20마디 | 4/4, 약 52 | 낮은 현·피아노 → 솔로 바이올린 → 호른·팀파니를 더한 합주 |

- 참고 방향은 사용자가 말한 에버플래닛 얼음섬 음악과 「hot milk」의 포근하고 통통 튀는 분위기다. 두 곡의 선율이나 음원은 사용하지 않았다.

선율·화성·믹스는 이 프로젝트에서 작성했다. 개별 악기 녹음은 Versilian Studios의 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e)에서 가져왔다. 사용한 업라이트 피아노는 Simon Dalzell(Ivy Audio)이 녹음했다. 이 라이브러리의 녹음 배포 조건은 [CC0 1.0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE)이다. 참고곡 MP3는 배포물에 포함되지 않는다.

행성곡은 `render-orchestra.mjs`가 만든다. 위 고정 버전의 VSCO 2 CE 저장소를 내려받아 폴더째 넘긴다.

`node render-orchestra.mjs <VSCO-2-CE 폴더> [ffmpeg] [행성] [악기별 출력 폴더]`

- 길이는 `dist/music.js`의 `MUSIC_LOOP_SECONDS`를 따른다. 빠르기의 작은 흔들림도 이 길이에 맞춰 조정한다.
- 음마다 가까운 음높이의 녹음을 고르고, 녹음이 여러 개면 번갈아 쓴다. 안쪽 성부는 화음이 바뀔 때 가장 가까운 음으로 움직인다.
- 악기마다 무대 위치와 울림 양이 다르다. 울림은 코드로 만든 2.7초 공연장 응답이며, 곡 끝의 울림이 처음으로 이어진다.
- 라이브러리의 옥타브 이름은 악기마다 기준이 다르다. 하프·피아노·솔로 바이올린은 C4가 가운데 도이고, 나머지 현악·목관·호른·글로켄·마림바는 C3이 가운데 도이다. 녹음 음높이를 측정해 확인했다.
- 메인 테마의 첼로·플루트·글로켄은 옛 기준 그대로라 악보보다 한 옥타브 높게 들린다. 이번에는 바꾸지 않았다.

메인 테마는 `render-music.mjs`가 만든다. 일반 실행판 빌드는 믹스 완료 파일 `dist/audio/music/*.ogg`를 내장한다. 다시 믹싱할 때만 `node render-music.mjs <샘플 폴더> [ffmpeg]`를 사용한다. 샘플 폴더에는 고정 버전 원본에서 아래 녹음을 이름에 맞춰 둔다.

| 로컬 이름 | VSCO 2 CE 원본 경로 |
|---|---|
| piano-low.wav | `Keys/Upright Piano/Player_dyn1_rr1_018.wav` |
| piano-high.wav | `Keys/Upright Piano/Player_dyn2_rr1_030.wav` |
| harp-low.wav | `Strings/Harp/KSHarp_C3_mf.wav` |
| harp-high.wav | `Strings/Harp/KSHarp_D4_mf.wav` |
| cello-low.wav | `Strings/Cello Section/susvib/susvib_D2_v1_1.wav` |
| cello-mid.wav | `Strings/Cello Section/susvib/susvib_C3_v1_1.wav` |
| cello-high.wav | `Strings/Cello Section/susvib/susvib_G3_v1_1.wav` |
| flute-mid.wav | `Woodwinds/Flute/susvib/LDFlute_susvib_A4_v1_1.wav` |
| flute-high.wav | `Woodwinds/Flute/susvib/LDFlute_susvib_E5_v1_1.wav` |
| glock.wav | `Percussion/Glock/glock_medium_C6.wav` |
| theme-snare.wav | `Percussion/Snare2-HitNS_v1_rr1_Sum.wav` |
| theme-tamb-1.wav | `Miscellania Raw/Misc 2/tamb2_1.wav` |
| theme-tamb-2.wav | `Miscellania Raw/Misc 2/tamb2_2.wav` |

행성 이동 때 이전 곡을 줄이고 새 곡을 올린다. 숨긴 탭에서는 연주 예약과 오디오 컨텍스트를 정지한다. 음악은 통합판에 제공하며 개별 행성 HTML과 보스전 별도 음악은 후속 작업이다.

## 한국어 나레이션

TTSMaker의 한국어 준혁 507 음성을 사용했다. 프롤로그 세 장면과 각 행성의 첫 소개, 총 일곱 장면의 MP3를 실행판 안에 넣었다. 보조 안내 네 장면은 글로 제공한다. 기본 음성 듣기는 꺼짐이다. 장면을 넘기거나 안내를 닫으면 음성을 중지하고, 재생 오류가 나면 글로 계속한다. 재생 중 배경음악을 줄이고 종료·중지·오류 시 복원한다.

게임 실행 중에는 TTSMaker에 접속하거나 대본을 전송하지 않는다. 브라우저에 별도의 한국어 음성 엔진이 없어도 내장 MP3를 사용한다. 보스 대응법, 퍼즐 정답, 히든 퀘스트의 조건을 음성에 추가하지 않았다.

제공처: https://ttsmaker.com/ko

사용 권한: https://ttsmaker.com/copyright_and_commercial_license_terms/ko

공식 조건 확인일: 2026-11-01. 생성 음성은 게임 내 사용과 재배포를 허용하는 이용 라이선스를 받으며, 음성 모델이나 기술의 소유권을 취득하는 것은 아니다. 생성 음원의 출처·대본·파일명은 `dist/audio/narration.json`에 기록했다.

일괄 원본은 `journey-intros.mp3`이며 장면 사이에 공식 입력 형식으로 5초 무음을 넣었다. `split-narration.mjs`는 인코딩 데이터에서 다섯 무음 구간을 검증한 뒤 그 안에서 잘라 여섯 개의 독립 MP3를 만든다. 글자 수로 재생 시간을 추정해 자르지 않는다.

## 검증 범위

- 음악: 다섯 곡의 반복 경계, 메뉴에서 켜기, 행성 이동 때 전환, 음성 중 줄임을 Chrome에서 측정으로 확인했다. 새 행성곡 네 곡은 사용자가 이전 버전과 비교해 듣고 확정했다(2026-12-29).
- 음성: TTSMaker의 Chrome 결과 화면에서 원본 재생 상태와 길이를 확인했다. 사용자의 청취 평가는 기록이 없다.
- 공개 안정판 v0.6.3에는 음악과 내장 음성이 없다. 상세 기록은 [VERIFICATION.md](../VERIFICATION.md)에 있다.
