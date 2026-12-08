-- Country and city are no longer asked for (members can mention a place in their bio), so a
-- finished profile no longer needs a country. The columns and any earlier answers stay.
alter table public.profiles drop constraint profiles_completed_requires_essentials;
alter table public.profiles add constraint profiles_completed_requires_essentials check (
  not onboarding_completed
  or (
    username is not null
    and member_type is not null
    and cardinality(fields) >= 1
    and career_stage is not null
  )
);
