# FastPrep practice on a free container host: Render (it sets $PORT) or a Hugging Face
# Space (port 7860). Runs as uid 1000; progress is kept in the private backup repo.
FROM python:3.12-alpine

RUN apk add --no-cache g++ git \
 && H=$(echo '#include <bits/stdc++.h>' | g++ -std=gnu++23 -x c++ -H -fsyntax-only - 2>&1 | grep -m1 'stdc++.h' | awk '{print $2}') \
 && mkdir -p /usr/local/share/fp-pch/bits \
 && cp "$H" /usr/local/share/fp-pch/bits/stdc++.h \
 && g++ -std=gnu++23 -O2 -pipe -fdiagnostics-color=never -w -x c++-header "$H" \
        -o /usr/local/share/fp-pch/bits/stdc++.h.gch

# the code and the problem bank, from GitHub (change CODE_REV or Factory rebuild to update)
ARG CODE_REV=main
RUN git clone --depth 1 --branch "$CODE_REV" https://github.com/ZiadMostafaGit/amazon-oa.git /src \
 && mkdir -p /app && cp -r /src/fastprep/practice /app/practice \
 && cp /src/fastprep/fastprep.py /src/fastprep/fastprep.db /app/ && rm -rf /src

RUN adduser -D -u 1000 user && mkdir -p /data && chown -R user /data /app
USER user
ENV FP_DATA=/data FP_BACKUP_REPO=ZiadMostafaGit/amazon-oa-backups PYTHONUNBUFFERED=1
WORKDIR /app/practice
EXPOSE 7860
CMD ["sh", "-c", "exec python serve.py --host 0.0.0.0 --port ${PORT:-7860} --progress-db /data/progress.db --image-cache /data/images"]
