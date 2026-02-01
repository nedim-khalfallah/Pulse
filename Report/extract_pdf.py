try:
    import PyPDF2
    with open('Report Guidelines.pdf', 'rb') as pdf_file:
        reader = PyPDF2.PdfReader(pdf_file)
        text = ''
        for page in reader.pages:
            text += page.extract_text() + '\n'
        print(text)
except ImportError:
    try:
        import fitz  # PyMuPDF
        doc = fitz.open('Report Guidelines.pdf')
        text = ''
        for page in doc:
            text += page.get_text()
        print(text)
    except ImportError:
        print("Neither PyPDF2 nor PyMuPDF is installed")
