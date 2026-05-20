
  # DevForge React + Express App
  
  <img width="778" height="677" alt="Screenshot 2026-04-08 at 2 26 24 PM" src="https://github.com/user-attachments/assets/a98db244-993a-4c35-950a-16e2f85a0b9d" />


  This project runs as a React frontend powered by Vite with an Express backend API.

  ## Requirements

  - Node.js 20 or newer
  - npm

  ## Install

  ```bash
  npm install
  ```

  ## Configure MongoDB and OpenAI

  Create a root `.env` file from `.env.example` and set:

  - `MONGODB_URI`
  - `OPENAI_API_KEY`
  - `OPENAI_MODEL` with `gpt-4.1-nano` as the low-cost default
  - `DEVFORGE_USER_ID` with a Mongo ObjectId string
  - `PORT` if you want a non-default backend port

  Restart the server after changing env values.

  ## Start in development

  ```bash
  npm run dev
  ```

  Keep that terminal running. This starts:

  - The React app at `http://localhost:5173`
  - The Express API at `http://localhost:3001`

  Open `http://localhost:5173` in your browser for the frontend while developing.

  The frontend proxies `/api` requests to the Express server during development.

  ## Production build

  ```bash
  npm run build
  ```

  ## Start the production server

  ```bash
  npm start
  ```

  In production, Express serves the built React app from `dist/` at `http://localhost:3001`.

  ## Quick URL guide

  - Use `http://localhost:5173` after `npm run dev`
  - Use `http://localhost:3001` after `npm start`

  ## Available API routes

  - `GET /api/health`
  - `GET /api/settings`
  - `GET /api/projects`
  - `POST /api/projects`
  - `PUT /api/projects/:projectId`
  - `POST /api/assets`
  - `PUT /api/assets/:assetId`
  - `POST /api/generate`

  ## LangGraph AI workflow

  Script generation and script editing run through a LangGraph workflow in the backend with these nodes:

  - Intent Classifier
  - Asset Type Router
  - Task Planner
  - Tool Selector
  - Tool Execution
  - Validator
  - Formatter
  - Save Asset Node

  The graph uses two schema-defined tools:

  - Script Generator Tool: `{ description } -> { code }`
  - Debug Tool: `{ code, error } -> { fixedCode, explanation }`

  The validator can route failed output back through the debug path before formatting and saving the final script.
  
