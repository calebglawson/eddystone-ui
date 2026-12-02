import { inputClass } from "../format";

/**
 * A date with an optional time of day beside it. The time needs a date, so it's
 * disabled without one and cleared with it.
 */
export function DateTimeInput(props: {
  day: string;
  time: string;
  onDay: (day: string) => void;
  onTime: (time: string) => void;
  dayLabel?: string;
  className?: string;
}) {
  return (
    <div className={`flex gap-2 ${props.className ?? ""}`}>
      <input
        type="date"
        aria-label={props.dayLabel ?? "Date"}
        className={inputClass}
        value={props.day}
        onChange={(e) => {
          props.onDay(e.target.value);
          if (!e.target.value) props.onTime("");
        }}
      />
      <input
        type="time"
        aria-label="Time (optional)"
        title="Time (optional)"
        className={`${inputClass} max-w-36`}
        value={props.time}
        disabled={!props.day}
        onChange={(e) => props.onTime(e.target.value)}
      />
    </div>
  );
}
