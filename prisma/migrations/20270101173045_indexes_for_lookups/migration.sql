-- CreateIndex
CREATE INDEX "Chat_senderId_idx" ON "Chat"("senderId");

-- CreateIndex
CREATE INDEX "Gig_userId_idx" ON "Gig"("userId");

-- CreateIndex
CREATE INDEX "Message_chatId_at_idx" ON "Message"("chatId", "at");

-- CreateIndex
CREATE INDEX "Order_userId_idx" ON "Order"("userId");

-- CreateIndex
CREATE INDEX "Order_gigId_idx" ON "Order"("gigId");
