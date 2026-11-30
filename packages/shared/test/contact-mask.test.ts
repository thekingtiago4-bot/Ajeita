import { describe, expect, it } from 'vitest';
import { maskContactInfo } from '../src/index.js';

describe('maskContactInfo', () => {
  it.each([
    'me chama no (11) 98765-4321',
    'zap 11987654321',
    '+55 11 9 8765 4321',
    'nove oito sete seis cinco quatro três dois um',
    'manda pra joao.silva@gmail.com',
    'joao arroba gmail ponto com',
    'olha meu site www.exemplo.com.br',
    'https://wa.me/5511987654321',
    'me segue @joaoreparos',
    'meusite.com.br/contato',
  ])('masks contact in %j', (msg) => {
    const r = maskContactInfo(msg);
    expect(r.masked).toBe(true);
    expect(r.text).toContain('•••');
    expect(r.text).not.toMatch(/\d{4}/);
  });

  it.each([
    'Posso ir amanhã às 14h, fica R$ 180.',
    'Um abraço, até sexta!',
    'São 3 quartos e 2 banheiros, apto 1204.',
    'O pneu é aro 15, 195/55.',
  ])('keeps ordinary message %j intact', (msg) => {
    expect(maskContactInfo(msg)).toEqual({ text: msg, masked: false });
  });
});
