import assert from "node:assert/strict";

export async function businessTests(t, { admin, owner, member, outsider, a, b, c }) {
    await t.test("business organisation, RBAC and tenant isolation", async () => {
        const organizationId = (await owner.query(
            "select public.register_cribwise_business('Northstar Housing','northstar-housing','ops@example.test') as id",
        )).rows[0].id;
        assert.ok(organizationId);

        const listed = (await owner.query(
            "select public.list_cribwise_business_organizations() as organizations",
        )).rows[0].organizations;
        assert.equal(listed[0].organizationId, organizationId);
        assert.equal(listed[0].role, "owner");

        await assert.rejects(outsider.query(
            "select public.update_cribwise_business_profile($1,'Stolen','ops@example.test','active')",
            [organizationId],
        ), /Business administration unavailable/);

        await owner.query(
            "select public.set_cribwise_business_member($1,$2,'participant','active')",
            [organizationId, b],
        );
        await owner.query(
            "select public.set_cribwise_business_member($1,$2,'coordinator','active')",
            [organizationId, c],
        );

        await assert.rejects(member.query(
            "select public.activate_cribwise_business($1)",
            [organizationId],
        ), /Business administration unavailable/);

        await assert.rejects(owner.query(
            "select * from cribwise_business.organization_profiles",
        ), { code: "42501" });
    });

    await t.test("workplaces, shifts and relocation programmes", async () => {
        const organizationId = (await owner.query(
            "select public.list_cribwise_business_organizations() as organizations",
        )).rows[0].organizations[0].organizationId;

        const workplaceId = (await owner.query(
            `select public.create_cribwise_business_workplace(
        $1,'Leeds office','1 Station Place','LS1 4JB','GB','Europe/London') as id`,
            [organizationId],
        )).rows[0].id;
        const shiftId = (await owner.query(
            `select public.create_cribwise_business_shift($1,'Day team','[1,2,3,4,5]'::jsonb,
        '09:00','17:30','Europe/London') as id`,
            [workplaceId],
        )).rows[0].id;
        assert.ok(shiftId);

        const workplaces = (await member.query(
            "select public.list_cribwise_business_workplaces($1) as workplaces",
            [organizationId],
        )).rows[0].workplaces;
        assert.deepEqual(workplaces, []);

        const programmeId = (await owner.query(
            `select public.create_cribwise_relocation_programme(
        $1,'Leeds relocation','Employer relocation support',2,null,null) as id`,
            [organizationId],
        )).rows[0].id;
        await owner.query(
            "select public.associate_cribwise_programme_workplace($1,$2)",
            [programmeId, workplaceId],
        );
        await owner.query(
            "select public.add_cribwise_programme_participant($1,$2)",
            [programmeId, b],
        );

        const programmes = (await member.query(
            "select public.list_cribwise_relocation_programmes($1) as programmes",
            [organizationId],
        )).rows[0].programmes;
        assert.equal(programmes[0].participantCount, null);
    });

    await t.test("expiring invitations and sponsored entitlements", async () => {
        const organizationId = (await owner.query(
            "select public.list_cribwise_business_organizations() as organizations",
        )).rows[0].organizations[0].organizationId;

        const invitation = (await owner.query(
            `select public.create_cribwise_employee_invitation(
        $1,'employee@example.test','participant',null) as invitation`,
            [organizationId],
        )).rows[0].invitation;
        assert.equal(invitation.token.length, 64);
        assert.equal((await admin.query(
            "select count(*)::int as count from cribwise_business.employee_invitations where status='pending'",
        )).rows[0].count >= 1, true);

        await owner.query(
            "select public.revoke_cribwise_employee_invitation($1)",
            [invitation.invitationId],
        );

        await admin.query("select public.configure_cribwise_usage_policy('premium.assistant',0,'month',100)");
        const product = (await admin.query(
            "select public.configure_cribwise_product('business_relocation','Relocation','One sponsored move',true) id",
        )).rows[0].id;
        const price = (await admin.query(
            "select public.configure_cribwise_price($1,'price_Move',1200,'GBP','one_time',1,'v1','Test terms',true) id", [product],
        )).rows[0].id;
        const purchase = (await owner.query(
            "select public.create_cribwise_commerce_purchase($1,gen_random_uuid(),'v1',true,$2)->>'purchaseId' id",
            [price, organizationId],
        )).rows[0].id;
        await admin.query("update cribwise_commerce.purchases set status='paid' where id=$1", [purchase]);
        const grantId = (await owner.query(
            `select public.sponsor_cribwise_business_entitlement(
        $1,$2,'premium.assistant','northstar-participant','Sponsored relocation support',
        now(),now()+interval '30 days',100,'month') as id`,
            [organizationId, b],
        )).rows[0].id;
        assert.ok(grantId);

        const sponsorships = (await owner.query(
            "select public.list_cribwise_business_sponsorships($1) as sponsorships",
            [organizationId],
        )).rows[0].sponsorships;
        assert.equal(sponsorships[0].accountId, b);

        await assert.rejects(member.query(
            "select public.revoke_cribwise_business_sponsorship($1)",
            [grantId],
        ), /Sponsorship unavailable/);
        await assert.rejects(outsider.query(
            "select * from cribwise_business.relocation_programmes",
        ), { code: "42501" });
    });
}
