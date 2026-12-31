import sharp from 'sharp';

/** Простые картинки для проверок рисуем на лету, чтобы не хранить их в репозитории. */
const draw = (body: string, w = 480, h = 480) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)).jpeg({ quality: 88 }).toBuffer();
const blend = (a: string, b: string) => `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`;

export const pictures = {
  warm: () => draw(blend('#f2c48a', '#b5562c') + '<circle cx="240" cy="330" r="120" fill="#8f3f22"/>'),
  cold: () => draw(blend('#eef5fa', '#a9c6da') + '<rect x="190" y="150" width="100" height="250" rx="16" fill="#f8fcff"/>'),
  loud: () => draw('<rect width="480" height="480" fill="#ff3fa0"/><circle cx="130" cy="130" r="120" fill="#ffe100"/><path d="M0 480L240 200L480 480Z" fill="#2f3bff"/><rect x="280" y="40" width="180" height="180" fill="#ff2d1f" transform="rotate(14 370 130)"/><text x="30" y="300" font-size="130" font-weight="900" fill="#fff">RAVE</text>'),
  quiet: () => draw('<rect width="480" height="480" fill="#f3f3f1"/><circle cx="240" cy="240" r="14" fill="#c9c9c4"/>'),
  rough: async () => sharp({ create: { width: 480, height: 480, channels: 3, background: '#b39b78', noise: { type: 'gaussian', mean: 140, sigma: 45 } } }).jpeg({ quality: 90 }).toBuffer(),
};
