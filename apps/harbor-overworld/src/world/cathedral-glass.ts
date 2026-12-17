import { panels } from './cathedral-mesh';

// A single mipmapped sheet for the cathedral. Draw the lead lines, panes
// and carved tracery once at startup, even for the distant tower windows.
export function cathedralGlass() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 1024;
  const context = sheet.getContext('2d');
  if (!context) return null;
  const ctx = context;
  const lead = '#191926';
  const brass = '#ffbe51';
  const ivory = '#fff0bb';
  const ruby = ['#8e1646', '#f34356', '#ff9753', '#c9315e'];
  const sea = ['#1a46a0', '#3686df', '#4ee4ee', '#2264ca'];
  const violet = ['#4237a1', '#8a5feb', '#e28cf8', '#5a44c6'];

  function paint(fill: string, stroke = lead, width = 3) {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function circle(
    x: number,
    y: number,
    r: number,
    color: string,
    line = 3,
    border = lead,
  ) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    paint(color, border, line);
  }

  function diamond(x: number, y: number, w: number, h: number, fill: string) {
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x - w, y);
    ctx.closePath();
    paint(fill);
  }

  function star(x: number, y: number, r: number, fill: string) {
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const radius = i % 2 ? r * 0.37 : i % 4 ? r * 0.7 : r;
      ctx.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
    }
    ctx.closePath();
    paint(fill, lead, 1.7);
  }

  function rose(x: number, y: number, r: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r / 250, r / 250);
    circle(0, 0, 246, '#8d7859', 6);
    circle(0, 0, 236, sea[0], 7);
    for (let i = 0; i < 48; i++) {
      ctx.rotate(Math.PI / 24);
      diamond(0, -223, 14, 12, i % 2 ? brass : ruby[1]);
    }
    circle(0, 0, 209, violet[0], 6);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      const color = i % 2 ? sea : ruby;
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.bezierCurveTo(-16, -84, -84, -167, 0, -208);
      ctx.bezierCurveTo(84, -167, 16, -84, 0, -40);
      ctx.closePath();
      paint(color[1], lead, 9);
      diamond(0, -97, 21, 51, color[2]);
      diamond(0, -96, 9, 25, ivory);
      circle(0, -158, 33, lead, 4, brass);
      for (const sign of [-1, 1]) {
        circle(14 * sign, -158, 12, color[2]);
        circle(0, -158 + 14 * sign, 12, color[2]);
      }
      circle(0, -158, 9, ivory);
      circle(0, -191, 6, brass, 2);
      ctx.rotate(Math.PI / 12);
      circle(0, -184, 17, '#83eeff', 6);
      diamond(0, -124, 12, 40, violet[2]);
      ctx.rotate(-Math.PI / 12);
    }
    circle(0, 0, 64, brass, 8);
    circle(0, 0, 54, sea[0], 4);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      diamond(0, -27, 12, 23, i % 2 ? ivory : brass);
    }
    circle(0, 0, 16, ruby[1], 4);
    ctx.restore();
  }

  function arch(x: number, bottom: number, r: number, h: number) {
    const y = bottom - h;
    ctx.beginPath();
    ctx.moveTo(x - r, bottom);
    ctx.lineTo(x - r, y + h * 0.36);
    ctx.quadraticCurveTo(x - r, y + h * 0.13, x, y);
    ctx.quadraticCurveTo(x + r, y + h * 0.13, x + r, y + h * 0.36);
    ctx.lineTo(x + r, bottom);
    ctx.closePath();
  }

  function lancet(
    x: number,
    bottom: number,
    r: number,
    h: number,
    colors: string[],
  ) {
    ctx.save();
    arch(x, bottom, r, h);
    paint(colors[0], lead, 7);
    ctx.clip();
    const step = h / 10;
    for (let i = 0; i <= 10; i++) {
      for (let j = -2; j <= 2; j++) {
        const u = x + r * (j + (i % 2) * 0.5);
        diamond(
          u,
          bottom - step * i,
          r / 2,
          step,
          colors[(i + Math.abs(j)) % 4],
        );
      }
    }
    arch(x, bottom - 5, r - 7, h - 22);
    ctx.strokeStyle = ivory;
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const i of [0.22, 0.55]) {
      const y = bottom - i * h;
      diamond(x, y, r * 0.86, h * 0.16, brass);
      diamond(x, y, r * 0.71, h * 0.14, colors === sea ? ruby[0] : sea[0]);
      for (const s of [-1, 1]) {
        circle(x, y + s * r * 0.26, r * 0.25, colors[1], 2);
        circle(x + s * r * 0.26, y, r * 0.25, colors[2], 2);
      }
      star(x, y, r * 0.54, ivory);
      circle(x, y, r * 0.115, brass, 1);
    }
    star(x, bottom - h * 0.792, r * 0.47, brass);
    ctx.restore();
  }

  // A little seascape in the sanctuary glass echoes the island lighthouse.
  function lighthouse() {
    ctx.save();
    arch(128, 475, 96, 433);
    paint('#193578', brass, 5);
    ctx.clip();
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12,
        b = ((i + 1) * Math.PI) / 12;
      ctx.beginPath();
      ctx.moveTo(128, 205);
      ctx.lineTo(128 + 300 * Math.cos(a), 205 + 300 * Math.sin(a));
      ctx.lineTo(128 + 300 * Math.cos(b), 205 + 300 * Math.sin(b));
      ctx.closePath();
      paint(i % 2 ? '#4c4bab' : '#242974', lead, 2);
    }
    for (const s of [-1, 1]) {
      star(128 + s * 49, 145, 18, brass);
      star(128 + s * 69, 255, 16, ivory);
      star(128 + s * 65, 310, 10, brass);
      ctx.beginPath();
      ctx.moveTo(128, 205);
      ctx.lineTo(128 + s * 111, 177);
      ctx.lineTo(128 + s * 111, 235);
      ctx.closePath();
      paint('#ffbb3b');
    }
    star(128, 98, 28, ivory);
    circle(128, 204, 37, '#ef6e35', 4);
    circle(128, 204, 29, brass, 2);
    star(128, 204, 27, ivory);
    for (let i = 0; i < 5; i++) {
      const y = 236 + 26 * i;
      const r = 21 + 3 * i;
      ctx.beginPath();
      ctx.moveTo(128 - r, y);
      ctx.lineTo(128 + r, y);
      ctx.lineTo(131 + r, y + 26);
      ctx.lineTo(125 - r, y + 26);
      ctx.closePath();
      paint(i % 2 ? '#de2647' : ivory, lead, 4);
    }
    arch(128, 367, 10, 31);
    paint(lead);
    for (let i = 0; i < 5; i++) {
      const y = 367 + i * 25;
      ctx.beginPath();
      ctx.moveTo(20, y);
      for (let j = 0; j < 6; j++) {
        const x = 20 + j * 36;
        ctx.quadraticCurveTo(x + 18, y + (j % 2 ? 14 : -14), x + 36, y);
      }
      ctx.lineTo(236, 488);
      ctx.lineTo(20, 488);
      paint(sea[(i + 1) % 4], lead, 4);
      diamond(128, y + 12, 49 - i * 7, 7, i % 2 ? brass : ivory);
    }
    ctx.restore();
  }

  function banner() {
    ctx.beginPath();
    ctx.moveTo(12, 4);
    ctx.lineTo(244, 4);
    ctx.lineTo(244, 399);
    ctx.lineTo(128, 506);
    ctx.lineTo(12, 399);
    ctx.closePath();
    paint('#951c35', '#5c1b2c', 6);
    ctx.clip();
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#73152f';
      ctx.fillRect(128 + side * 74, 0, side * 31, 500);
      ctx.strokeStyle = brass;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(128 + side * 99, 5);
      ctx.lineTo(128 + side * 99, 394);
      ctx.lineTo(128, 481);
      ctx.stroke();
      ctx.save();
      ctx.translate(128, 262);
      ctx.rotate(side * 0.69);
      const metal = side > 0 ? ivory : brass;
      ctx.fillStyle = metal;
      ctx.fillRect(-8, -105, 16, 197);
      ctx.fillRect(0, -103, 32 * side, 30);
      circle(0, 103, 26, '#961831', 13, metal);
      ctx.restore();
    }
    ctx.fillStyle = brass;
    ctx.fillRect(120, 34, 16, 72);
    ctx.fillRect(99, 54, 58, 14);
    for (let i = 0; i < 3; i++) {
      const w = 45 + i * 11;
      ctx.fillRect(128 - w, 103 + i * 22, w * 2, 14);
    }
    diamond(128, 410, 18, 32, brass);
  }

  ctx.lineJoin = 'round';
  for (const [kind, [x, y]] of Object.entries(panels)) {
    ctx.save();
    ctx.translate(x * 256, y * 256);
    if (kind === 'rose') rose(256, 256, 250);
    else if (kind === 'banner') banner();
    else {
      arch(128, 495, 117, 481);
      paint('#776953', '#443f40', 10);
      arch(128, 484, 105, 452);
      paint(lead, '#cfb58a', 6);
      if (kind === 'louvre') {
        ctx.clip();
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = '#504440';
          ctx.fillRect(0, 54 + i * 37, 256, 13);
          ctx.fillStyle = '#2e2626';
          ctx.fillRect(0, 67 + i * 37, 256, 11);
        }
      } else if (kind === 'lancet') {
        lighthouse();
      } else {
        const colors = kind === 'blue' ? sea : kind === 'red' ? ruby : violet;
        const count = kind === 'tracery' ? 3 : 2;
        for (let i = 0; i < count; i++)
          lancet(29 + ((i + 0.5) * 198) / count, 477, 94 / count, 311, colors);
        rose(128, 126, 65);
        for (const side of [-1, 1]) circle(128 + side * 61, 162, 13, brass);
      }
    }
    ctx.restore();
  }
  return sheet;
}
