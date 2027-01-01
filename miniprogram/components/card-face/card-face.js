Component({
  properties: {
    card: { type: Object, value: {} },
    hallName: { type: String, value: '' },
    owned: { type: Boolean, value: true },
    mode: { type: String, value: 'full' },
    side: { type: String, value: 'front' },
  },

  data: {
    src: '',
    fallback: '',
    imgFailed: false,
  },

  observers: {
    'card, mode, side, owned': function (card, mode, side, owned) {
      var src = '';
      if (card) {
        src = side === 'back' ? (card.backArt || '') : (card.art || '');
      }
      this.setData({ src: src, imgFailed: false });
    },
  },

  methods: {
    onImgError() {
      if (!this.data.imgFailed) {
        this.setData({ src: '', imgFailed: true });
      }
    },
  },
});
