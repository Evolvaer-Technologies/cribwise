import assert from "node:assert/strict";

export const read = async (client,query) => (await client.query("select public.cribwise_community_read($1) as data",[query])).rows[0].data;
export const write = async (client,action) => (await client.query("select public.cribwise_community_write($1) as data",[action])).rows[0].data;
export const tag = (id,level,audience="public")=>({propertyId:id,canonicalId:id,level,audience,confirmed:true});
export const passport=(client,id,options={})=>read(client,{tab:"Passport",id,...options});

export async function propertyDiscussions(t,{admin,alice,bob,anon,a,b,group,groupHome,home,room,published,open,child,insert,publicOffer,privateOffer,listing}){
  const create=(propertyTag,extra={})=>write(alice,{op:"create",body:"Test property discussion",propertyTag,...extra});
  const flat1=await insert(child,[open,"dwelling",published,"building","flat"]);
  const flat2=await insert(child,[open,"dwelling",published,"building","flat"]);
  const bedroom=await insert(child,[open,"room",flat1,"dwelling","room"]);
  const ids=async(client,id,opts)=>(await passport(client,id,opts)).map(x=>x.id);
  await t.test("exact building, flat, room and offer discussions never fan out",async()=>{
    const buildingPost=await create(tag(published,"building"));
    assert.deepEqual(await ids(anon,flat1),[]);
    assert.deepEqual(await ids(anon,flat2),[]);
    const flatPost=await create(tag(flat1,"dwelling"));
    const roomPost=await create(tag(bedroom,"room"));
    assert.deepEqual(await ids(anon,published),[buildingPost]);
    assert.deepEqual(await ids(anon,flat1),[flatPost]);
    assert.deepEqual(await ids(anon,flat2),[]);
    assert.deepEqual(await ids(anon,bedroom),[roomPost]);
    const offerPost=await create({...tag(published,"building"),offerId:publicOffer});
    assert.deepEqual(await ids(anon,published,{offerId:publicOffer}),[offerPost]);
    await admin.query("update cribwise_listings set published=false where id=$1",[listing]);
    assert.deepEqual(await ids(anon,published),[buildingPost]);
    await admin.query("update cribwise_listings set published=true where id=$1",[listing]);
    await write(alice,{op:"delete",id:offerPost,revision:1});
    assert.deepEqual(await ids(anon,published),[buildingPost]);
  });
  await t.test("unconfirmed, incorrect level, stale canonical ID and unrelated offer roll back atomically",async()=>{
    const count=async()=> (await admin.query("select count(*) from kw_community.entries")).rows[0].count;
    const before=await count();
    for(const value of [{...tag(flat1,"dwelling"),confirmed:false},tag(flat1,"room"),
      {...tag(flat1,"dwelling"),canonicalId:flat2},{...tag(flat1,"dwelling"),offerId:publicOffer},
      {...tag(published,"building"),offerId:privateOffer},tag(home,"building")]) await assert.rejects(create(value));
    assert.equal(await count(),before);
  });
  await t.test("unresolved references stay private, corrections move one association with revision checks",async()=>{
    const id=await create({confirmed:true,audience:"private",unresolved:"Private import",level:"dwelling"});
    const find=async client=>(await read(client,{tab:"Latest",search:"Test property"})).items.find(x=>x.id===id);
    assert.equal((await find(alice)).propertyTag.unresolved,"Private import");
    assert.equal((await find(anon)).propertyTag,undefined);
    const correct={op:"retag",expectedUser:a,id,revision:1,propertyTag:tag(flat1,"dwelling")};
    await assert.rejects(write(bob,{...correct,expectedUser:b}));
    await write(alice,correct);
    await assert.rejects(write(alice,correct));
    await assert.rejects(write(alice,{...correct,revision:2,propertyTag:tag(home,"building")}));
    assert.ok((await ids(anon,flat1)).includes(id));
    await write(alice,{...correct,revision:2,propertyTag:tag(flat2,"dwelling")});
    assert.ok(!(await ids(anon,flat1)).includes(id));
    assert.deepEqual(await ids(anon,flat2),[id]);
    await write(alice,{...correct,revision:3,propertyTag:null});
    assert.deepEqual(await ids(anon,flat2),[]);
  });
  await t.test("private and group associations are scoped and revoked with access",async()=>{
    await assert.rejects(read(anon,{tab:"Targets"}));
    assert.ok(!(await read(bob,{tab:"Targets"})).some(t=>t.id===home));
    await assert.rejects(write(bob,{op:"create",body:"other",propertyTag:tag(home,"building","private")}));
    const privateId=await create({...tag(room,"room","private"),offerId:privateOffer});
    assert.deepEqual(await ids(alice,room),[privateId]);
    assert.deepEqual(await ids(bob,room),[]);
    assert.equal((await read(bob,{tab:"Latest"})).items.find(x=>x.id===privateId).propertyTag,undefined);
    assert.equal((await admin.query("select visibility from cribwise_property_scopes where owner_id=$1",[a])).rows[0].visibility,"private");
    const groupId=await create(tag(groupHome,"building","group"),{groupId:group});
    assert.deepEqual(await ids(alice,groupHome),[]);
    assert.deepEqual(await ids(alice,groupHome,{groupId:group}),[groupId]);
    await assert.rejects(create(tag(groupHome,"building","public")));
    await admin.query("insert into cribwise_group_members(group_id,user_id,role) values($1,$2,'member')",[group,b]);
    assert.deepEqual(await ids(bob,groupHome,{groupId:group}),[groupId]);
    await admin.query("delete from cribwise_group_members where group_id=$1 and user_id=$2",[group,b]);
    assert.deepEqual(await ids(bob,groupHome,{groupId:group}),[]);
    const draft=await create(tag(flat2,"dwelling"),{draft:true});
    assert.deepEqual(await ids(anon,flat2),[]);
    await admin.query("update cribwise_property_features set enabled=false");
    assert.deepEqual(await ids(anon,published),[]);
    await assert.rejects(write(alice,{op:"publish",id:draft,revision:1}));
    await admin.query("update cribwise_property_features set enabled=true");
    await write(alice,{op:"publish",id:draft,revision:1});
    assert.deepEqual(await ids(anon,flat2),[draft]);
    await admin.query("insert into kw_community.members(account,moderator) values($1,true) on conflict(account) do update set moderator=true",[b]);
    await write(bob,{op:"hide",id:draft,revision:2});
    assert.deepEqual(await ids(anon,flat2),[]);
  });
  await t.test("structured observations remain pending until moderator approval",async()=>{
    const structured={category:"Household expense report",value:"180",unit:"GBP/month",
      sourceRelationship:"current_resident",expense:{billingPeriod:"Monthly",householdSize:3,
        scope:"whole_household",amountKind:"actual"}};
    const id=await write(alice,{op:"create",body:"Our household paid 180",
      propertyTag:tag(published,"building"),structured,draft:false,anonymous:true});
    const mine=await read(alice,{tab:"Latest"});
    assert.deepEqual(mine.items.find(x=>x.id===id)?.structured,structured);
    assert.equal((await read(anon,{tab:"Latest"})).items.find(x=>x.id===id)?.structured,undefined);
    await admin.query("insert into kw_community.members(account,moderator) values($1,true) on conflict(account) do update set moderator=true",[b]);
    await write(bob,{op:"approve",id,revision:1});
    assert.deepEqual((await passport(anon,published)).find(x=>x.id===id)?.payload,structured);
    assert.equal((await admin.query("select count(*) from cribwise_jobs.queue where job_type='process_community_observation'")).rows[0].count, "1");
    await assert.rejects(anon.query(
      "select public.cribwise_assistant_retrieve($1)",
      [{question:"household expense",propertyId:published}],
    ),{code:"42501"});
    assert.deepEqual((await alice.query(
      "select public.cribwise_assistant_retrieve($1) as data",
      [{question:"household expense",propertyId:published}],
    )).rows[0].data,[]);
    await write(alice,{op:"permission",entryId:id,purpose:"property_intelligence",
      policyVersion:"test-v1",publish:true,intelligence:true});
    const retrieved=(await alice.query(
      "select public.cribwise_assistant_retrieve($1) as data",
      [{question:"household expense",propertyId:published}],
    )).rows[0].data;
    assert.equal(retrieved.length,1);
    assert.equal(retrieved[0].id,id);
    assert.equal(retrieved[0].category,structured.category);
    assert.equal(retrieved[0].level,"building");
    assert.match(retrieved[0].limitation,/not independently verified/);
    assert.equal("body" in retrieved[0],false);
    assert.equal("author" in retrieved[0],false);
    assert.deepEqual((await alice.query(
      "select public.cribwise_assistant_retrieve($1) as data",
      [{question:"household expense",propertyId:home}],
    )).rows[0].data,[]);
  });
  await admin.query("delete from cribwise_properties where id=any($1)",[[bedroom,flat1,flat2]]);
}
