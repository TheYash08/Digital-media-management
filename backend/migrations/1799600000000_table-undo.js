// Undo in the Tasks table. Taking a task out of Approved clears the day it was
// finished, and pay for freelancers goes by that day. This keeps it, so undoing
// a slip puts the task back in the month it was really approved in.
exports.up = (pgm) => {
  pgm.sql('ALTER TABLE tasks ADD COLUMN last_finished_at TIMESTAMPTZ;');
};

exports.down = (pgm) => {
  pgm.sql('ALTER TABLE tasks DROP COLUMN last_finished_at;');
};
