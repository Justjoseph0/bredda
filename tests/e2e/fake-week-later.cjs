// Test only, loaded with NODE_OPTIONS=--require: the app's clock runs 7 days ahead, as if the page
// were visited a week after the build.
const RealDate = Date;
const OFFSET = 7 * 24 * 60 * 60 * 1000;
function WeekLater(...args) {
  if (!new.target) return new RealDate(RealDate.now() + OFFSET).toString();
  return args.length ? new RealDate(...args) : new RealDate(RealDate.now() + OFFSET);
}
WeekLater.prototype = RealDate.prototype;
WeekLater.now = () => RealDate.now() + OFFSET;
WeekLater.parse = RealDate.parse;
WeekLater.UTC = RealDate.UTC;
globalThis.Date = WeekLater;
