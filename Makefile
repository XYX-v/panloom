.PHONY: test data-ecoli data-ecoli-graph

test:
	npm test --prefix web
	D:\Anaconda\python.exe -m unittest discover -s pipeline -p "test_*.py"

data-ecoli:
	D:\Anaconda\python.exe pipeline/ecoli_download.py
	D:\Anaconda\python.exe pipeline/ecoli_genes.py

data-ecoli-graph:
	D:\Anaconda\python.exe pipeline/ecoli_graph.py
	D:\Anaconda\python.exe pipeline/ecoli_view.py
