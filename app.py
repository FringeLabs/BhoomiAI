import os
import traceback
import asyncio
from quart import Quart, request, jsonify, render_template, send_from_directory, make_response
from data_fetcher import generate_context_parallel, context_to_text, forward_geocode
from langchain_community.vectorstores import FAISS
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_ollama import ChatOllama
from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnablePassthrough

app = Quart(__name__)
rag_chain = None
current_site_text = ""

print("Initializing Embeddings & LLM...")
embeddings = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
llm = ChatOllama(model="gemma3:4b", temperature=0.15)

prompt = ChatPromptTemplate.from_template("""You are BhoomiAI Developed by FringeLabs, an expert industrial site analysis and location intelligence assistant for India.

Use the site data below to answer the question. Focus on:
- Infrastructure readiness for industrial use
- Environmental constraints
- Demographic and workforce context
- Economic and regulatory environment

Site Data:
{context}

Question:
{question}

Provide a precise, data-backed answer.
always mention your name while answering queries.
also be specific yes or no, by weighing all the aspects!""")


def _llm_invoke(text: str) -> str:
    """Synchronous LLM call — safe to run in thread executor."""
    return llm.invoke(text).content


def build_rag_chain(text_context: str) -> None:
    """Builds a new FAISS vectorstore and RAG chain from text context."""
    global rag_chain, current_site_text
    current_site_text = text_context
    docs = [Document(page_content=text_context)]
    vectorstore = FAISS.from_documents(docs, embeddings)
    retriever = vectorstore.as_retriever(search_kwargs={"k": 1})
    rag_chain = (
        {"context": retriever, "question": RunnablePassthrough()}
        | prompt
        | llm
        | StrOutputParser()
    )



@app.route("/")
async def index():
    return await render_template("index.html")

@app.route("/frames/<section>/<filename>")
async def serve_frame(section, filename):
    frames_dir = os.path.join(app.root_path, "static", "frames", section)
    response = await make_response(await send_from_directory(frames_dir, filename))
    response.headers["Cache-Control"] = "public, max-age=31536000"
    return response


@app.route("/api/analyze_location", methods=["POST"])
async def analyze_location():
    try:
        data = await request.json
        if not data:
            return jsonify({"error": "No JSON body provided."}), 400

        lat = data.get("lat")
        lon = data.get("lon")
        query = data.get("query", "").strip()

        # Forward geocode text input
        if (lat is None or lon is None) and query:
            print(f"[APP] Forward geocoding: {query}")
            lat, lon = await forward_geocode(query)
            if lat is None or lon is None:
                return jsonify({"error": f"Could not geocode '{query}'. Try a more specific name."}), 400

        if lat is None or lon is None:
            return jsonify({"error": "Provide lat/lon coordinates or a location name."}), 400

        try:
            lat, lon = float(lat), float(lon)
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid coordinates — must be numbers."}), 400

        if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
            return jsonify({"error": "Coordinates out of range."}), 400

        print(f"[APP] Analyzing {lat}, {lon}...")

        context = await generate_context_parallel(lat, lon, llm_fn=_llm_invoke)
        text_format = context_to_text(context)

        loop = asyncio.get_running_loop()
        await loop.run_in_executor(None, build_rag_chain, text_format)

        print(f"[APP] Done. Context text length: {len(text_format)} chars")

        return jsonify({
            "status": "success",
            "context": context,
            "text_summary": text_format,
        })

    except Exception as e:
        print(f"[APP] /analyze_location error:\n{traceback.format_exc()}")
        return jsonify({"error": f"Analysis engine error: {type(e).__name__}: {e}"}), 500


@app.route("/api/chat", methods=["POST"])
async def chat():
    global rag_chain
    if not rag_chain:
        return jsonify({"error": "No site analysed yet. Please analyse a location first."}), 400

    try:
        data = await request.json
        if not data:
            return jsonify({"error": "No JSON body."}), 400
        question = (data.get("question") or "").strip()
        if not question:
            return jsonify({"error": "Question is required."}), 400

        print(f"[APP] Chat: {question}")
        loop = asyncio.get_running_loop()
        result = await loop.run_in_executor(None, rag_chain.invoke, question)
        return jsonify({"response": result})

    except Exception as e:
        print(f"[APP] /chat error:\n{traceback.format_exc()}")
        return jsonify({"error": f"Chat error: {type(e).__name__}: {e}"}), 500


@app.route("/api/health", methods=["GET"])
async def health():
    return jsonify({
        "status": "ok",
        "model": "gemma3:4b",
        "rag_ready": rag_chain is not None,
    })


if __name__ == "__main__":
    app.run(host="localhost", port=8000, debug=True)
