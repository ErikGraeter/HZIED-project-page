// Numbered display equations in native MathML, built from a few string helpers.

export const i = (s: string) => `<mi>${s}</mi>`;
export const t = (s: string) => `<mi mathvariant="normal">${s}</mi>`;
export const n = (s: string | number) => `<mn>${s}</mn>`;
export const o = (s: string) => `<mo>${s}</mo>`;
export const row = (...a: string[]) => `<mrow>${a.join('')}</mrow>`;
export const sub = (a: string, b: string) => `<msub>${row(a)}${row(b)}</msub>`;
export const sup = (a: string, b: string) => `<msup>${row(a)}${row(b)}</msup>`;
export const subsup = (a: string, b: string, c: string) => `<msubsup>${row(a)}${row(b)}${row(c)}</msubsup>`;
export const frac = (a: string, b: string) => `<mfrac>${row(a)}${row(b)}</mfrac>`;
export const sqrt = (...a: string[]) => `<msqrt>${a.join('')}</msqrt>`;
export const paren = (...a: string[]) => row('<mo stretchy="true">(</mo>', ...a, '<mo stretchy="true">)</mo>');
export const floor = (...a: string[]) => row('<mo stretchy="true">⌊</mo>', ...a, '<mo stretchy="true">⌋</mo>');
export const unit = (s: string) => `<mspace width="0.2em"/><mtext>${s}</mtext>`;
export const gap = '<mspace width="1.6em"/>';

export const Rp = sub(i('R'), t('p'));
export const Rst = sub(i('R'), o('⋆'));
export const Mst = sub(i('M'), o('⋆'));
export const Lst = sub(i('L'), o('⋆'));
export const Sabs = sub(i('S'), t('abs'));
export const Ntr = sub(i('N'), t('tr'));
export const Nmin = sub(i('N'), t('min'));
export const T14 = sub(i('T'), n(14));
export const NSR = t('NSR');
export const SN = t('S/N');
export const dmin = sub(i('δ'), t('min'));
export const qmin = sub(row(o('('), SN, o(')')), t('min'));
export const Rsn = subsup(i('R'), t('min'), t('S/N'));
export const Rdepth = subsup(i('R'), t('min'), i('δ'));

const wrap = (body: string, block: boolean) => `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${block ? 'block' : 'inline'}">${body}</math>`;

export function M({ children }: { children: string }) {
  return <span className="m" dangerouslySetInnerHTML={{ __html: wrap(children, false) }} />;
}
export function Eq({ num, children }: { num: number | string; children: string }) {
  return (
    <div className="eq" id={`eq-${num}`}>
      <div className="eq-body" dangerouslySetInnerHTML={{ __html: wrap(children, true) }} />
      <span className="eq-num">({num})</span>
    </div>
  );
}
