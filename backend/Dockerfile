FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONIOENCODING=utf-8

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    docker.io \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN mkdir -p /app/data/user_workspaces /app/data/agent_workspaces /app/skills /app/uploads/covers /app/uploads/images /app/releases

EXPOSE 15174

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "15174"]
