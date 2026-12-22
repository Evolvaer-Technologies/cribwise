import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { useAccount } from "../account";

Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
const mocks = vi.hoisted(()=>({
  remove:vi.fn(), store:vi.fn(), events:vi.fn(), signOut:vi.fn(),
  session: { user:{id:"first"}, refresh_token:"refresh",access_token:"sensitive" },
}));
vi.mock("expo-secure-store",()=>({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY:4, getItemAsync:async()=>null, setItemAsync:mocks.store, deleteItemAsync:mocks.remove,
}));
vi.mock("react-native",()=>({AppState:{currentState:"active",addEventListener:()=>({remove(){}})}}));
vi.mock("../api",()=>({
  settings:()=>({url:"https://fixture.invalid"}),
  authClient:()=>({auth:{
    signInWithPassword:async()=>({data:{session:mocks.session}}),
    signOut:mocks.signOut, startAutoRefresh:vi.fn(), stopAutoRefresh:vi.fn(),
    onAuthStateChange:(callback:unknown)=>{mocks.events(callback);return {data:{subscription:{unsubscribe(){}}}};},
  }}),
}));
it("persists only refresh credentials and locks on failed secure erasure",async()=>{
  let account!:ReturnType<typeof useAccount>;
  function Harness(){account=useAccount();return null;}
  let tree!:ReactTestRenderer;
  await act(async()=>{tree=create(<Harness/>);});
  await act(async()=>account.login({email:"fixture@example.invalid",password:"never-save"}));
  expect(account.owner).toBe("first");
  expect(mocks.store).toHaveBeenCalledWith("kribwise.refresh.fixture.invalid","refresh",{keychainAccessible:4});
  const notify=mocks.events.mock.calls[0][0];
  await act(async()=>notify("TOKEN_REFRESHED",{...mocks.session,refresh_token:"changed"}));
  expect(mocks.store.mock.calls.at(-1)?.[1]).toBe("changed");
  expect(mocks.store.mock.calls.filter(([key])=>key==="kribwise.refresh.fixture.invalid")).toHaveLength(2);
  expect(JSON.stringify(mocks.store.mock.calls)).not.toMatch(/sensitive|never-save/);
  const beforeLogout=mocks.store.mock.calls.length;
  mocks.remove.mockRejectedValueOnce(Error("locked"));
  await act(async()=>account.logout());
  expect(account.owner).toBeUndefined();
  expect(account.locked).toBe(true);
  await act(async()=>notify("TOKEN_REFRESHED",mocks.session));
  expect(mocks.store).toHaveBeenCalledTimes(beforeLogout);
  await act(async()=>account.logout());
  expect(account.locked).toBe(false);
  await act(async()=>tree.unmount());
});
