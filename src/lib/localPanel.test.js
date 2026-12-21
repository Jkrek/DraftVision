import {runPanel} from './localPanel';
const data = {brief:'Pick seven',records:{one:'a',two:'b',three:'c'},options:['A','B'],
  goal:'choose',roles:{Scout:'one'},chair:'GM'};
test('scout opens second record, then skeptic and GM each get an isolated context', async () => {
  const destroy = jest.fn();
  const prompt = jest.fn().mockResolvedValueOnce('1').mockResolvedValue('0');
  const engine = {create:async()=>({prompt,destroy})};
  const result = await runPanel(data, jest.fn(), new AbortController().signal, engine);
  expect(result.trace[0].sources).toEqual(['one','three']);
  expect(result.trace[1].challenge).toEqual(0);
  expect(result.calls).toBe(4);
  expect(destroy).toHaveBeenCalledTimes(4);
});
test('invalid model response cannot become a decision', async () => {
  const engine = {create:async()=>({prompt:async()=>'42',destroy:()=>{}})};
  await expect(runPanel(data,jest.fn(),new AbortController().signal,engine)).rejects.toThrow('Invalid decision');
});
