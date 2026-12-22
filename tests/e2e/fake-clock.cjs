// Test only, loaded with NODE_OPTIONS=--require: the app's clock runs FAKE_CLOCK_DAYS days ahead
// (the landing page a week later, the daily reminder jobs on a Monday and on a Sunday).
const RealDate = Date;
const OFFSET = Number(process.env.FAKE_CLOCK_DAYS || 0) * 24 * 60 * 60 * 1000;
function Shifted(...args) {
  if (!new.target) return new RealDate(RealDate.now() + OFFSET).toString();
  return args.length ? new RealDate(...args) : new RealDate(RealDate.now() + OFFSET);
}
Shifted.prototype = RealDate.prototype;
Shifted.now = () => RealDate.now() + OFFSET;
Shifted.parse = RealDate.parse;
Shifted.UTC = RealDate.UTC;
globalThis.Date = Shifted;
