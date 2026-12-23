import React from 'react';
import {MemoryRouter} from 'react-router-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import {anonFetch} from '../../lib/api';
import {BoardRoom} from './DraftRoom';

jest.mock('../../lib/api', () => ({anonFetch:jest.fn()}));

test('the displayed leader and margin use the same score after a preference change', async () => {
  const players = [['Board leader',84.1,0.17],['Team fit',73.8,1],['Other',71.5,1]].map(
    ([name,success_probability,pressure],i) => ({
      name, success_probability, pressure, page:'/player/'+i, player_id:String(i), cohort:{successes:null}
    }));
  const room = {players, team:'NO', name:'New Orleans', pick:7, baseline:0, analysis:{},
    case:{records:{}}, sources:[], snapshot:true};
  anonFetch.mockImplementation(async path => ({
    ok:true,json:async()=>path.endsWith('/teams') ? {teams:{NO:'Saints'}} : room
  }));
  render(<MemoryRouter><BoardRoom/></MemoryRouter>);
  await screen.findByText(/Board leader leads Team fit by 10.3 scenario points/);
  fireEvent.change(screen.getByRole('slider'),{target:{value:'25'}});
  expect(screen.getByText(/Team fit leads Other by 2.3 scenario points/)).toBeTruthy();
  expect(screen.queryByText(/NaN/)).toBeNull();
});
