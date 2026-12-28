import { useRef } from 'react';
import { MonsterCard } from '@battle/components/MonsterCard';
import { Backdrop } from '@battle/components/Scenery';
import { popIn } from '@battle/fx/entrance';
import { useGSAP } from '@battle/fx/gsap';
import type { Monster } from '@battle/types';
import { Choice } from './Choice';
import { upper, type Egg } from './monsters';
import { navigateTo } from './swap/integration';

export type EndingKind = 'boss' | 'first' | 'lose';

const HEADINGS: Record<EndingKind, string> = {
  boss: 'ボスを倒した！',
  first: '1体目に勝った！',
  lose: 'ナイスバトル！',
};

/** おわりの画面:展示版でできることと、つぎの行き先(design/portfolio-demo.md の 流れ6) */
export function Ending({ kind, egg, monster }: { kind: EndingKind; egg: Egg; monster: Monster }) {
  const rootRef = useRef<HTMLElement>(null);
  useGSAP(() => { popIn(rootRef.current!.querySelectorAll('.ending__pop'), 0.1); }, { scope: rootRef });
  const portfolio = window.MONJAN_SITE?.portfolioUrl;
  const next = [{ label: 'ほかのたまごも割る', onPick: () => navigateTo('../') }];
  if (portfolio) next.push({ label: '作品ページへ戻る', onPick: () => navigateTo(portfolio) });

  return (
    <main ref={rootRef} className="screen ending" data-testid="ending">
      <Backdrop />
      <h1 className="ending__heading">{HEADINGS[kind]}</h1>
      <div className="ending__card ending__pop"><MonsterCard monster={monster} /></div>
      <section className="ending__board ending__pop">
        <div className="ending__mix" role="img" aria-label={`${egg.object}と${egg.animal}から生まれた ${monster.name}`}>
          <img src={upper(egg.objectImage)} alt="" /><i>×</i><img src={upper(egg.animalImage)} alt="" />
        </div>
        <p className="ending__lead">展示版では、<em>撮った物</em>と<em>47種類の動物</em>で作れます</p>
        <p className="ending__sub">スマホで撮った物を、AI がその場で世界に1枚の絵にします</p>
        <p className="ending__notes">
          体験版のモンスターは、前もって AI で作ったものです<br />くしの写真:Nataliya Vaitkevich / Pexels<br />
          音声素材:<a href="https://amitaro.net/" target="_blank" rel="noopener" data-own-keys>あみたろの声素材工房（https://amitaro.net/）</a>
        </p>
      </section>
      <Choice options={next} />
    </main>
  );
}
