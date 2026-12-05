import { describe, expect, it } from 'vitest';
import { parseSpec, weaponBuilds, weaponBuildLinks } from './wiki-gunsmith.ts';

// Shortened from the wiki's "Gunsmith - M4A1" and "Gunsmith Master - Part 12" (December 2026).
const M4A1 = `==Guide==
[[M4A1]] specifications:
*60 Durability
*37 or greater ergonomics
*300 or less recoil
*800 or greater sighting range
*3.8 kg or less in weight
*A magazine with a capacity of at least 60
*A silencer
'''Note:''' Despite the quest specifying a 8 slot build, 10 slots are currently accepted.

==Builds==
'''This is one example of many possible configurations.'''
====<font color="red">Notes:</font>====
* This build is based on a standard [[M4A1]] from [[Peacekeeper]] LL3.
* The quest check mark is not consistent even when all requirements are met, it not being present doesn't mean the gun can't be handed over.
<div style="display:table"><tabber>Shopping List=
<div class="mobileonly">'''Shopping List'''</div>
{| class="wikitable sortable"
!Icon
!Attachment
!Sold By
!Loyalty Level
|-
! colspan="4" |Magazine - You only need one of the below
|-
![[File:STANAG magazine 60-round MAG5 -5.56x45.png|link=AR-15 5.56x45 SureFire MAG5-60 STANAG 60-round magazine]]
|[[AR-15 5.56x45 SureFire MAG5-60 STANAG 60-round magazine]]
|[[Peacekeeper]]
|LL3 (Barter)
|-
! colspan="4" |OR
|-
![[File:Magpul PMAG D-60.png|link=AR-15 5.56x45 Magpul PMAG D-60 STANAG 60-round magazine]]
|[[AR-15 5.56x45 Magpul PMAG D-60 STANAG 60-round magazine]]
|[[Peacekeeper]]<hr/>[[Ref]]
|LL4 (Barter)<hr/>LL4
|-
![[File:260mmm4icon.png|link=AR-15 5.56x45 10.3 inch barrel]]
|[[AR-15 5.56x45 10.3 inch barrel]]
|<br/>[[Peacekeeper]]<hr/>[[Mechanic]]
|LL2 (Barter)<br>LL3<hr/>LL2 (Barter)
|-
|}
|-|Inspect View=
<div class="mobileonly">'''Inspect View'''</div>
[[File:Gunsmith4Inspect.png|link={{filepath:Gunsmith4Inspect.png}}]]
|-|Modding Screen=
<div class="mobileonly">'''Modding Screen'''</div>
[[File:Gunsmith4Mods.png|800px|link={{filepath:Gunsmith4Mods.png}}]]
</tabber></div>

{{Navbox quests}}`;

const PART_12 = `==Guide==
[[PP-19-01]] specifications:
* 60 Durability
* Over 49 ergonomics
* [[AK Zenit RK-3 pistol grip]] (Black)

[[T-5000M]] specifications:
* 60 Durability
* Over 18 ergonomics
* A magazine
* [[Harris S-BRM 6-9" Bipod]]

[[Glock 17]] specifications:
* 60 Durability
* [[Glock 9x19 Double Diamond 114mm threaded barrel]]

==Builds==
<div style="display:table"><tabber>PP-19-01 Shop. List=
{| class="wikitable sortable"
!Icon
!Attachment
!Sold By
!Loyalty Level
|-
![[File:Rk-3.png|link=AK Zenit RK-3 pistol grip]]
|[[AK Zenit RK-3 pistol grip]] (Black)
|[[Skier]]
|LL3
|}
|-|PP-19-01 Insp. View=
[[File:GunsmithOFPP-19-01Inspect.png|link={{filepath:GunsmithOFPP-19-01Inspect.png}}]]
|-|PP-19-01 Mod. Screen=
[[File:GunsmithOFPP-19-01Modding.png|800px|link={{filepath:GunsmithOFPP-19-01Modding.png}}]]
|-|T-5000M Shop. List=
{| class="wikitable sortable"
!Icon
!Attachment
!Sold By
!Loyalty Level
|-
![[File:Bipod.png|link=Harris S-BRM 6-9" Bipod]]
|[[Harris S-BRM 6-9" Bipod]]
|[[Skier]]
|LL2
|}
|-|Glock 17 Shop. List=
{| class="wikitable sortable"
!Icon
!Attachment
!Sold By
!Loyalty Level
|-
![[File:Dd114.png|link=Glock 9x19 Double Diamond 114mm threaded barrel]]
|[[Glock 9x19 Double Diamond 114mm threaded barrel]]
|[[Mechanic]]
|LL2
|}
</tabber></div>`;

describe('parseSpec', () => {
  it('reads stats with their comparison', () => {
    expect(parseSpec('60 Durability')).toMatchObject({ kind: 'durability', value: 60 });
    expect(parseSpec('45 or greater ergonomics')).toMatchObject({ kind: 'ergonomics', compare: '>=', value: 45 });
    expect(parseSpec('Over 10 ergonomics')).toMatchObject({ kind: 'ergonomics', compare: '>', value: 10 });
    expect(parseSpec('Less than 550 recoil')).toMatchObject({ kind: 'recoil', compare: '<', value: 550 });
    expect(parseSpec('2,000 or greater sighting range')).toMatchObject({ kind: 'sightingRange', compare: '>=', value: 2000 });
    expect(parseSpec('3.5 kg or less in weight')).toMatchObject({ kind: 'weight', compare: '<=', value: 3.5 });
    expect(parseSpec('4 or fewer cells of space')).toMatchObject({ kind: 'size', compare: '<=', value: 4 });
  });

  it('reads magazines, silencers, any-part lines and named parts', () => {
    expect(parseSpec('A magazine with a capacity of at least 60')).toMatchObject({ kind: 'magazine', compare: '>=', value: 60 });
    expect(parseSpec('A magazine with a capacity of 10 or no magazine')).toMatchObject({ kind: 'magazine', value: 10, orNone: true });
    expect(parseSpec('A magazine')).toEqual({ kind: 'magazine', text: 'A magazine' });
    expect(parseSpec('A silencer').kind).toBe('silencer');
    expect(parseSpec('Any [[Weapon mods#Tactical combo devices|tactical device]] (such as the [[NcSTAR Tactical Blue Laser]])')).toEqual({
      kind: 'tacticalDevice',
      text: 'Any tactical device (such as the NcSTAR Tactical Blue Laser)',
    });
    expect(parseSpec('Any [[Weapon mods#Foregrips|foregrip]]').kind).toBe('foregrip');
    expect(parseSpec('[[AK Zenit RK-3 pistol grip]] (Black)')).toMatchObject({ kind: 'part', parts: ['AK Zenit RK-3 pistol grip'], variant: 'Black' });
    // A colour in the part's own name is no variant.
    expect(parseSpec('[[Magpul RVG foregrip (FDE)]]')).toEqual({ kind: 'part', text: 'Magpul RVG foregrip (FDE)', parts: ['Magpul RVG foregrip (FDE)'] });
    expect(parseSpec('[[AKS-74/AKS-74U Zenit PT Lock]] + [[AK Zenit PT-3 "Klassika" stock]]').parts).toEqual([
      'AKS-74/AKS-74U Zenit PT Lock',
      'AK Zenit PT-3 "Klassika" stock',
    ]);
  });
});

describe('weaponBuilds', () => {
  it('reads the specifications, notes, shopping list and pictures of a build', () => {
    const [build, ...rest] = weaponBuilds(M4A1);
    expect(rest).toEqual([]);
    expect(build.weapon).toBe('M4A1');
    expect(build.specs.map((s) => s.kind)).toEqual(['durability', 'ergonomics', 'recoil', 'sightingRange', 'weight', 'magazine', 'silencer']);
    expect(build.notes).toEqual(['Despite the quest specifying a 8 slot build, 10 slots are currently accepted.']);
    expect(build.buildNotes).toEqual(['This build is based on a standard M4A1 from Peacekeeper LL3.']);
    expect(build.shopping).toEqual([
      { heading: 'Magazine - You only need one of the below' },
      {
        title: 'AR-15 5.56x45 SureFire MAG5-60 STANAG 60-round magazine',
        icon: 'STANAG magazine 60-round MAG5 -5.56x45.png',
        sellers: [{ trader: 'Peacekeeper', offers: ['LL3 (Barter)'] }],
      },
      { heading: 'OR' },
      {
        title: 'AR-15 5.56x45 Magpul PMAG D-60 STANAG 60-round magazine',
        icon: 'Magpul PMAG D-60.png',
        sellers: [
          { trader: 'Peacekeeper', offers: ['LL4 (Barter)'] },
          { trader: 'Ref', offers: ['LL4'] },
        ],
      },
      {
        title: 'AR-15 5.56x45 10.3 inch barrel',
        icon: '260mmm4icon.png',
        sellers: [
          { trader: 'Peacekeeper', offers: ['LL2 (Barter)', 'LL3'] },
          { trader: 'Mechanic', offers: ['LL2 (Barter)'] },
        ],
      },
    ]);
    expect(build.pictures).toEqual(['Gunsmith4Mods.png', 'Gunsmith4Inspect.png']);
  });

  it('pairs each weapon with the tabs that name it', () => {
    const builds = weaponBuilds(PART_12);
    expect(builds.map((b) => b.weapon)).toEqual(['PP-19-01', 'T-5000M', 'Glock 17']);
    expect(builds.map((b) => b.shopping.map((l) => ('title' in l ? l.title : l.heading)))).toEqual([
      ['AK Zenit RK-3 pistol grip'],
      ['Harris S-BRM 6-9" Bipod'],
      ['Glock 9x19 Double Diamond 114mm threaded barrel'],
    ]);
    expect(builds[0].shopping[0]).toMatchObject({ variant: 'Black' });
    expect(builds[0].pictures).toEqual(['GunsmithOFPP-19-01Modding.png', 'GunsmithOFPP-19-01Inspect.png']);
    expect(builds[1].specs[2]).toEqual({ kind: 'magazine', text: 'A magazine' });
    expect(weaponBuildLinks(builds)).toContain('Harris S-BRM 6-9" Bipod');
  });

  it('keeps the label a page shows for a weapon', () => {
    const [build] = weaponBuilds('==Guide==\n[[TDI KRISS Vector Gen.2 9x19 submachine gun|KRISS Vector 9x19]] specifications:\n* 60 Durability');
    expect(build).toMatchObject({ weapon: 'TDI KRISS Vector Gen.2 9x19 submachine gun', label: 'KRISS Vector 9x19' });
  });

  it('gives nothing for other quest pages', () => {
    expect(weaponBuilds('==Guide==\nGo to the dorms.\n* Find the key')).toEqual([]);
    expect(weaponBuilds('==Objectives==\n* Survive')).toEqual([]);
  });
});
