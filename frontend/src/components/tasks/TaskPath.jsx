import React from 'react';
import { motion } from 'motion/react';
import { StatusMark, getStatusConfig } from '../../utils/formatters';

const STEPS = ['Briefed', 'In progress', 'Needs approval', 'Approved'];

// The heart of Velnox: how far this piece of work is from brief to approved.
// The line grows when the task moves on.
export const TaskPath = ({ status }) => {
  const s = getStatusConfig(status);
  return (
    <ol className="relative grid grid-cols-4" aria-label={`Progress: ${s.label}`}>
      <span className="absolute left-2 top-[9px] h-[2px] bg-line" style={{ right: 'calc(25% - 18px)' }} aria-hidden="true" />
      <motion.span className="absolute left-2 top-[9px] h-[2px] bg-purple origin-left" style={{ right: 'calc(25% - 18px)' }} aria-hidden="true"
        initial={false} animate={{ scaleX: s.step / 3 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }} />
      {STEPS.map((label, i) => {
        const here = i === s.step;
        return (
          <li key={label} aria-current={here ? 'step' : undefined} className="relative">
            <span className="flex w-5 h-5 items-center justify-center rounded-full bg-white">
              {here ? <StatusMark status={status} size={20} />
                : <span className={`w-2.5 h-2.5 rounded-full ${i < s.step ? 'bg-purple' : 'bg-line-strong'}`} />}
            </span>
            <span className={`mt-1.5 block pr-2 text-tiny ${here ? 'text-ink font-semibold' : 'text-mute'}`}>{here ? s.label : label}</span>
          </li>
        );
      })}
    </ol>
  );
};

export default TaskPath;
