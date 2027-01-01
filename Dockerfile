FROM node:26-alpine AS deps
WORKDIR /app

ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit-dev && npm cache clean --force

FROM node:26-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

USER node

# ১. deps স্টেজ থেকে production node_modules আনুন (সঠিক permission সহ)
COPY --chown=node:node --from=deps /app/node_modules ./node_modules

# ২. প্রজেক্টের ফাইল কপি করুন (অবশ্যই .dockerignore থাকতে হবে)
COPY --chown=node:node . .

# nothins to add 

EXPOSE 4000

CMD [ "node", "server.js" ]