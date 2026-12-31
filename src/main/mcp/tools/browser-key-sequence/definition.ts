import { defineTool } from '../tool-definition.js'

export const browserKeySequence = defineTool({
  name: 'browser_key_sequence',
  title: 'Play timed key downs and ups',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'interact',
  destructive: true,
  description: 'Play 1 to 200 timed key events in one tab, for games and other pages that read held keys. Each event is { atMs, type: down or up, key }, '
    + 'with atMs an integer 0..10000 that never decreases. Keys are those of browser_hold_key except Insert, plus Shift, the only modifier, '
    + 'which applies to the keys pressed while it is down; KeyboardEvent.code names (KeyD, Digit1, ShiftLeft) work too. Every key must be up by '
    + 'the last event. No text or auto-repeat is sent. When an event is over 17 ms late the rest moves by that delay, so the gaps stay as '
    + 'planned; over 10 s in all stops it. Returns DISPATCH_ACKNOWLEDGED with startEpochMs, sentAtMs, maxLateMs and scheduleShiftMs. Same page, '
    + 'lock and authority rules as browser_hold_key: a change, a pause, the person\'s lock or a dialog stops the sequence and releases every key '
    + 'still down. After a key went down a failure is OUTCOME_UNKNOWN and must not be replayed; an unconfirmed release blocks further holds and '
    + 'sequences on that page until it is closed.'
})
