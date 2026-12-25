// 홈 '이지스가 만든 제품'. 포트폴리오에 이미 공개한 내용만 적는다.
// 진행 중인 고객사 개발 건은 이름도 제품도 적지 않는다. 고객 이름, 수량, 금액도 적지 않는다. [ko, en, zh]
export const made = {
  h2: ['이지스가 만든 제품', 'Products we made', '我们制作的产品'],
  sub: ['설계부터 맡은 전자제품도, 현장에서 쓰는 장비도 만듭니다.', 'From electronics we designed to equipment used on the shop floor.', '既有从设计开始承接的电子产品，也有现场使用的设备。'],
  // 사진이 있는 제품
  photos: [
    {
      src: '/home/hair-dryer.webp', w: 1280, h: 960,
      alt: ['분홍색 헤어드라이기와 노즐이 담긴 제품 상자', 'Pink hair dryer with nozzles in its retail box', '粉色吹风机与风嘴装在产品包装盒中'],
      t: ['헤어드라이기', 'Hair dryer', '吹风机'],
      d: ['디자인부터 회로 설계, 포장 구성까지 맡았습니다.', 'We handled the design, the circuit and the packaging.', '从外观设计、电路设计到包装均由我们负责。'],
    },
    {
      src: '/home/label-applicator.webp', w: 1080, h: 810,
      alt: ['작업대 위에 놓인 탁상용 라벨부착기', 'Desktop label applicator on a workbench', '放在工作台上的桌面贴标机'],
      t: ['탁상용 라벨부착기', 'Desktop label applicator', '桌面贴标机'],
      d: ['투명 스티커를 90도로 붙이는 장비입니다.', 'Applies clear stickers at a 90-degree angle.', '可贴 90 度透明贴纸。'],
    },
  ],
  // 쓸 수 있는 사진이 아직 없는 제품은 글로만 적는다
  texts: [
    {
      t: ['각도조절 테이프 절단기', 'Adjustable-angle tape cutter', '可调角度胶带切割机'],
      d: ['한 번에 두 개씩 자르고, 측면 각도를 조절해 자투리까지 모두 쓸 수 있습니다.', 'Cuts two at a time, and the adjustable side angle means no offcuts are wasted.', '一次可切两个，侧面角度可调，边角料也能全部利用。'],
    },
  ],
  more: ['제작 품목 모두 보기', 'See everything we make', '查看全部制作品类'],
};
