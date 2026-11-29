// B8: a customer UI string in the display preference (Hindi with English beneath, Hindi only, or English only).
import { fill, Tx } from '../ui/tx.tsx';
import { pair, type StringKey } from './strings.ts';

export function T({ k, inline = false, vars, className }: { k: StringKey; inline?: boolean; vars?: Readonly<Record<string, string | number>>; className?: string }) {
  const p = pair(k);
  return <Tx p={vars ? fill(p, vars) : p} inline={inline} {...(className ? { className } : {})} />;
}
