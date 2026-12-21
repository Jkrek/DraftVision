import {roomScore} from './roomScore';
test('preference changes order without editing the source projection',()=>{
  const rows=[{success_probability:84.1,pressure:.17},{success_probability:73.8,pressure:1}];
  expect(roomScore(rows,0)[0].index).toBe(0);
  expect(roomScore(rows,15)[0].index).toBe(1);
  expect(rows[1].success_probability).toBe(73.8);
});
