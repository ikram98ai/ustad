import React from "react";
import PageContainer from "@/app/components/PageContainer";
import prisma from "@/prisma/client";
import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import authOptions from "@/app/auth/authOptions";
import GigForm from "@/app/gigs/_components/GigFormLazy";

interface Props {
  params: Promise<{ id: string }>;
}

const EditGigPage = async ({ params }: Props) => {
  const session = await getServerSession(authOptions);
  const { id } = await params;
  const gig = await prisma.gig.findUnique({
    where: { id },
  });

  if (!gig || gig.userId !== session?.user.id) notFound();

  const professions = await prisma.profession.findMany();
  return (
    <PageContainer>
      <GigForm gig={gig} professions={professions} />
    </PageContainer>
  );
};

export default EditGigPage;
