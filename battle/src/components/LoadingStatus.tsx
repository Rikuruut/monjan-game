import { GuideMascot } from './GuideMascot';

/** 進捗が分かるときだけ完了した割合を表示する。 */
export function LoadingStatus({ progress }: { progress?: number }) {
  const percent = progress === undefined ? undefined : Math.round(progress * 100);
  return (
    <div className="load-status">
      <GuideMascot talking={false} className="load-status__guide" testId="loading-guide" />
      <div className="load-status__body">
        <div className="load-status__line">
          <span>じゅんびちゅう…</span>
          {percent !== undefined && <b>{percent}%</b>}
        </div>
        <div className="load-status__track" role="progressbar" aria-label="じゅんびちゅう" aria-valuenow={percent}>
          <div className="load-status__fill" style={percent === undefined ? undefined : { width: percent + '%' }} />
        </div>
      </div>
    </div>
  );
}
