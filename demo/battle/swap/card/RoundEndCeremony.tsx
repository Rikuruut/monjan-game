import { useEffect, type ComponentProps } from 'react';
import { RoundEndCeremony as ShowCeremony } from '@battle/card/RoundEndCeremony';
import { Choice } from '../../Choice';
import { useDemo } from '../../demoContext';

// 1体目に かったあとだけ「ボスに挑む / ここで終わる」を 出す。ほかは 展示版のまま
export function RoundEndCeremony(props: ComponentProps<typeof ShowCeremony>) {
  const demo = useDemo();
  useEffect(() => demo.onRoundEnd(), []);
  return (
    <>
      <ShowCeremony {...props} />
      {props.kind === 'next' && props.done && (
        <Choice options={[
          { label: 'ボスに挑む', onPick: props.onPress, sound: null },
          { label: 'ここで終わる', onPick: demo.onStop, sound: null },
        ]} />
      )}
    </>
  );
}
