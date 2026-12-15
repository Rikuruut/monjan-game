import { PadText } from '../components/PadMark';
import { GuideMascot } from '../components/GuideMascot';
import { FuriganaText } from '../components/Furigana';

// カードと同じ枠に置く。配り直し・画面の拡縮でも穴と吹き出しが一緒に動く。
export function TutorialSpotlight({ text }: { text: string }) {
  return (
    <div className="cb-tour" role="dialog" aria-label="スキルの せつめい" data-testid="tutorial-tour">
      <div className="cb-tour__hole" aria-hidden="true" />
      <div className="cb-tour__tip">
        <GuideMascot talking={false} className="cb-tour__mascot" testId="tutorial-tour-mascot" />
        <span className="cb-tour__body">
          <strong className="cb-tour__text" data-testid="tutorial-tour-tip" aria-label={text}><FuriganaText text={text} /></strong>
          <span className="cb-tour__next"><PadText text="● OK" /></span>
        </span>
      </div>
    </div>
  );
}
