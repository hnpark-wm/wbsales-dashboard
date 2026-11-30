# WB 성과리뷰 화면

GitHub Pages용 화면 코드다. 계산 엔진과 로우 파일은 PC의 별도 Node 서버가 처리한다.

- 이 저장소에는 원본 Excel, 계산 데이터, 업로드 파일, 인증 정보가 없다.
- GitHub Pages만으로 계산·업로드 서버를 실행하지는 않는다.
- 외부 API 주소와 서버의 정확한 CORS 허용 설정을 준비한 뒤 배포한다.
- Repository variable WB_API_ORIGIN에 API의 HTTPS origin을 설정한다.
- main 브랜치에 push하면 Actions의 Deploy Pages가 화면을 자동 배포한다. Actions에서 수동 실행도 가능하다.
- API 주소가 없으면 빌드가 실패한다. 미연결 화면을 완료된 앱으로 배포하지 않는다.
- 서버 PC와 외부 연결 프로그램이 켜져 있어야 한다.

로컬 빌드: WB_API_ORIGIN 환경변수 설정 후 node scripts/build.mjs.

## 이후 수정할 때

1. 현재 PC 프로젝트의 public/에서 화면을 수정하고 localhost:4320에서 확인한다.
2. 이 저장소에서 node scripts/sync-from-local.cjs 로 허용된 화면 파일만 가져온다.
3. git diff로 변경을 확인하고 commit/push한다. main push 후 Pages 배포가 자동 실행된다.
4. Actions의 배포 성공과 실제 GitHub 주소에서 조회·업로드 창을 확인한다.

로우 업로드·취소와 데이터 재계산은 PC 서버에서 처리된다. 데이터 변경만으로 GitHub commit이나 배포를 할 필요는 없다.
서버 코드 수정은 PC 서버의 코드 감지/재시작 대상이며 이 저장소에 복사하지 않는다.
공개 API 주소가 바뀌면 저장소 변수 WB_API_ORIGIN을 바꾸고 Deploy Pages를 다시 실행한다.
계정·저장소 이름이 바뀌면 Pages 주소와 PC 서버 lib/web-access.js의 정확한 허용 origin도 확인한다.
사이트 루트는 대시보드, review.html은 성과표다. 서버 PC와 ngrok 연결이 켜져 있어야 조회/업로드가 가능하다.
