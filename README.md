# WB 성과리뷰 화면

GitHub Pages용 화면 코드다. 계산 엔진과 로우 파일은 PC의 별도 Node 서버가 처리한다.

- 이 저장소에는 원본 Excel, 계산 데이터, 업로드 파일, 인증 정보가 없다.
- GitHub Pages만으로 계산·업로드 서버를 실행하지는 않는다.
- 외부 API 주소와 서버의 정확한 CORS 허용 설정을 준비한 뒤 배포한다.
- Repository variable WB_API_ORIGIN에 API의 HTTPS origin을 설정한다.
- Actions의 Deploy Pages를 실행하면 정적 화면을 배포한다.
- API 주소가 없으면 빌드가 실패한다. 미연결 화면을 완료된 앱으로 배포하지 않는다.
- 서버 PC와 외부 연결 프로그램이 켜져 있어야 한다.

로컬 빌드: WB_API_ORIGIN 환경변수 설정 후 node scripts/build.mjs.
